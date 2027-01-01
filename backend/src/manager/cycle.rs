//! Independent account clocks; completed reports are not the scheduling database.
use super::*;

const SHARDS: usize = 64;
const REMOVED_ACCOUNT: &str = "CPR账号已删除，已停止该账号的检测和归组";

fn shard(id: &str) -> usize {
    usize::from(u8::from_str_radix(&banks::hash(id.as_bytes())[..2], 16).unwrap()) % SHARDS
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct CycleAccount {
    pub last_verdict: String,
    pub admitted_at: u64,
    pub next_check_at: Option<u64>,
    pub last_result_at: Option<u64>,
    pub job_id: Option<String>,
    pub error: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    paused_reason: Option<String>,
}

#[derive(Default)]
struct Bucket {
    records: BTreeMap<String, CycleAccount>,
    version: Option<u64>,
    dirty: bool,
}

pub(super) struct CycleStore([Bucket; SHARDS]);

impl Default for CycleStore {
    fn default() -> Self {
        Self(std::array::from_fn(|_| Bucket::default()))
    }
}

impl CycleStore {
    pub async fn load(&mut self, host: &HostClient) -> Result<(), PluginFault> {
        for index in 0..SHARDS {
            if let Some(record) =
                host::state_get(host, "cycle", &format!("accounts-{index}")).await?
            {
                self.0[index].records = serde_json::from_value(record.value)
                    .map_err(|_| fault("自动循环账号状态格式错误"))?;
                self.0[index].version = Some(record.version);
            }
        }
        Ok(())
    }

    pub fn get(&self, id: &str) -> Option<&CycleAccount> {
        self.0[shard(id)].records.get(id)
    }

    fn put(&mut self, id: String, record: CycleAccount) {
        let bucket = &mut self.0[shard(&id)];
        bucket.records.insert(id, record);
        bucket.dirty = true;
    }

    fn records(&self) -> impl Iterator<Item = (&String, &CycleAccount)> {
        self.0.iter().flat_map(|bucket| bucket.records.iter())
    }

    async fn save(&mut self, host: &HostClient) -> Result<(), PluginFault> {
        for (index, bucket) in self
            .0
            .iter_mut()
            .enumerate()
            .filter(|(_, bucket)| bucket.dirty)
        {
            bucket.version = Some(
                host::state_put(
                    host,
                    "cycle",
                    &format!("accounts-{index}"),
                    &bucket.records,
                    bucket.version,
                )
                .await?,
            );
            bucket.dirty = false;
        }
        Ok(())
    }
}

fn first_due(
    added_at: Option<u64>,
    started_at: u64,
    admitted_at: u64,
    initial_batch: bool,
    delay_minutes: u32,
) -> Option<u64> {
    let added_at = added_at?;
    let from = if added_at > started_at {
        added_at
    } else if initial_batch {
        started_at
    } else {
        admitted_at
    };
    Some(from.saturating_add(u64::from(delay_minutes) * 60_000))
}

impl Manager {
    pub fn cycle_enabled(&self) -> bool {
        self.control
            .config
            .cycle
            .as_ref()
            .is_some_and(|cycle| cycle.enabled)
    }

    pub fn cycle_status(&self) -> Value {
        let config = self.control.config.cycle.as_ref();
        let enabled = self.cycle_enabled();
        let accounts: Vec<_> = self.cycle_store.records().map(|(id, record)| {
            let selected = config.is_some_and(|cycle| {
                cycle.scope == "all" || cycle.account_ids.contains(id)
            });
            let job = record.job_id.as_ref().and_then(|id| {
                self.jobs.iter().find(|(job, _)| &job.id == id).map(|(job, _)| job)
            });
            let state = if let Some(job) = job {
                if job.active() {
                    if job.status == "running" { "running" } else { "queued" }
                } else if job.cycle_unsettled() {
                    if job.group_state == "failed" { "error" } else { "moving" }
                } else if !enabled || !selected || record.paused_reason.is_some() { "paused" } else if record.error.is_some() {
                    "error"
                } else if record.last_verdict == "unknown" { "waiting_first" } else { record.last_verdict.as_str() }
            } else if !enabled || !selected || record.paused_reason.is_some() {
                "paused"
            } else if record.error.is_some() {
                "error"
            } else if record.last_verdict == "unknown" {
                "waiting_first"
            } else {
                record.last_verdict.as_str()
            };
            json!({
                "accountId":id,"state":state,"lastVerdict":record.last_verdict,
                "nextCheckAt":record.next_check_at,"lastResultAt":record.last_result_at,
                "jobId":record.job_id,"error":record.paused_reason.as_ref().or(record.error.as_ref())
            })
        }).collect();
        json!({
            "enabled":enabled,"firstEnabledAt":self.control.cycle_started_at,
            "error":self.cycle_error,"accounts":accounts
        })
    }

    pub(super) async fn validate_cycle_groups(
        host: &HostClient,
        cycle: &CycleConfig,
    ) -> Result<(), PluginFault> {
        let groups = host::groups(host).await?;
        if !groups
            .iter()
            .any(|group| group.id == cycle.fallback_group_id)
            || !groups
                .iter()
                .any(|group| group.id == cycle.degraded_group_id)
            || cycle
                .account_groups
                .values()
                .any(|ids| !all_exist(ids, &groups))
        {
            return Err(fault(
                "自动循环的正常目标、兜底或降智分组不存在，请重新选择",
            ));
        }
        Ok(())
    }

    async fn save_cycle(&mut self, host: &HostClient) -> Result<(), PluginFault> {
        if let Err(error) = self.cycle_store.save(host).await {
            self.loaded = false;
            return Err(error);
        }
        Ok(())
    }

    async fn discover_cycle_accounts(
        &mut self,
        host: &HostClient,
        rows: &[Account],
    ) -> Result<(), PluginFault> {
        let Some(config) = self
            .control
            .config
            .cycle
            .as_ref()
            .filter(|cycle| cycle.enabled)
        else {
            return Ok(());
        };
        let started = self
            .control
            .cycle_started_at
            .ok_or_else(|| fault("自动循环缺少启用时间"))?;
        let admitted = now();
        let initial = self.control.cycle_initialized_at.is_none();
        for account in rows {
            let previous = self.cycle_store.get(&account.id).cloned();
            if previous.is_none() && !config.includes(account) {
                continue;
            }
            let paused_reason = if !config.includes(account) {
                Some("账号不在当前自动循环范围".to_owned())
            } else if !account.enabled {
                Some("CPR账号已停用，自动循环保留原到期时间".to_owned())
            } else if account.schedule_blocked() {
                Some("账号休班或班次额度已满，等待恢复".to_owned())
            } else if matches!(account.status.as_str(), "quota_paused" | "disabled") {
                Some("CPR账号额度暂停或不可调度，等待恢复".to_owned())
            } else {
                None
            };
            if let Some(mut record) = previous.clone()
                && (record.next_check_at.is_some() || record.job_id.is_some())
            {
                if record.paused_reason != paused_reason {
                    record.paused_reason = paused_reason;
                    self.cycle_store.put(account.id.clone(), record);
                }
                continue;
            }
            let admitted_at = previous
                .as_ref()
                .map_or(admitted, |record| record.admitted_at);
            let due = first_due(
                account.added_at,
                started,
                admitted_at,
                initial
                    || previous
                        .as_ref()
                        .is_some_and(|record| record.admitted_at == started),
                config.initial_delay_minutes,
            );
            self.cycle_store.put(
                account.id.clone(),
                CycleAccount {
                    last_verdict: "unknown".into(),
                    admitted_at: if initial && due.is_none() {
                        started
                    } else {
                        admitted_at
                    },
                    next_check_at: due,
                    last_result_at: None,
                    job_id: None,
                    error: due
                        .is_none()
                        .then(|| "CPR账号添加时间缺失或格式无效，等待重新读取".into()),
                    paused_reason,
                },
            );
        }
        self.save_cycle(host).await?;
        if initial {
            self.control.cycle_initialized_at = Some(admitted);
            self.save(host).await?;
        }
        Ok(())
    }

    pub(super) async fn submit_cycle(
        &mut self,
        host: &HostClient,
        requested: &[String],
        busy: Option<&BTreeSet<String>>,
    ) -> Result<Vec<String>, PluginFault> {
        let rows = host::accounts(host).await?;
        if self.control.cycle_initialized_at.is_none() {
            return Ok(vec![]);
        }
        self.enqueue_cycle(host, &rows, Some(requested), busy, None)
            .await
    }

    async fn enqueue_cycle(
        &mut self,
        host: &HostClient,
        rows: &[Account],
        requested: Option<&[String]>,
        busy: Option<&BTreeSet<String>>,
        deadline: Option<tokio::time::Instant>,
    ) -> Result<Vec<String>, PluginFault> {
        let Some(config) = self
            .control
            .config
            .cycle
            .as_ref()
            .filter(|cycle| cycle.enabled)
        else {
            return Ok(vec![]);
        };
        let time = now();
        let mut due: Vec<_> = rows
            .iter()
            .filter_map(|account| {
                let record = self.cycle_store.get(&account.id)?;
                let due = record.next_check_at?;
                (config.includes(account)
                    && requested.is_none_or(|ids| ids.contains(&account.id))
                    && due <= time
                    && record.job_id.is_none()
                    && account.enabled
                    && !account.schedule_blocked()
                    && !matches!(account.status.as_str(), "quota_paused" | "disabled")
                    && !self.account_busy(&account.id)
                    && busy.is_none_or(|ids| !ids.contains(&account.id)))
                .then_some((due, account.id.clone()))
            })
            .collect();
        due.sort();
        let mut submitted = vec![];
        for (due_at, id) in due.into_iter().take(500) {
            if deadline.is_some_and(|at| {
                at.saturating_duration_since(tokio::time::Instant::now()) < Duration::from_secs(8)
            }) {
                break;
            }
            let request = format!("cycle-{due_at}-{}", &banks::hash(id.as_bytes())[..32]);
            let ids = self
                .submit_from(host, vec![id.clone()], &request, Trigger::Cycle, rows)
                .await?;
            if let Some(job_id) = ids.first() {
                let mut record = self.cycle_store.get(&id).unwrap().clone();
                record.job_id = Some(job_id.clone());
                record.error = None;
                self.cycle_store.put(id, record);
                self.save_cycle(host).await?;
            }
            submitted.extend(ids);
        }
        Ok(submitted)
    }

    pub(super) async fn run_cycle(&mut self, host: &HostClient) -> Result<(), PluginFault> {
        if !self.cycle_enabled() && !self.jobs.iter().any(|(job, _)| job.cycle_unsettled()) {
            return Ok(());
        }
        let rows = match host::accounts(host).await {
            Ok(rows) => {
                self.cycle_error = None;
                rows
            }
            Err(error) => {
                self.cycle_error = Some(format!("自动循环读取CPR账号失败：{}", error.message));
                return Ok(());
            }
        };
        self.retire_missing_cycle_accounts(host, &rows).await?;
        if !self.cycle_enabled() {
            return Ok(());
        }
        self.discover_cycle_accounts(host, &rows).await?;
        self.enqueue_cycle(host, &rows, None, None, self.deadline)
            .await?;
        Ok(())
    }

    async fn retire_missing_cycle_accounts(
        &mut self,
        host: &HostClient,
        rows: &[Account],
    ) -> Result<(), PluginFault> {
        let present: BTreeSet<_> = rows.iter().map(|account| account.id.as_str()).collect();
        let removed: Vec<_> = self
            .cycle_store
            .records()
            .filter(|(id, _)| !present.contains(id.as_str()))
            .map(|(id, _)| id.clone())
            .collect();
        for id in removed {
            if self.deadline.is_some() && self.remaining() < Duration::from_secs(8) {
                break;
            }
            let tasks: Vec<_> = self
                .jobs
                .iter()
                .enumerate()
                .filter(|(_, (job, _))| job.account_id == id && job.cycle_unsettled())
                .map(|(index, _)| index)
                .collect();
            for index in tasks {
                let job = &mut self.jobs[index].0;
                if job.active() {
                    job.finish("cancelled", "inconclusive", REMOVED_ACCOUNT, now());
                } else {
                    job.status = "cancelled".into();
                    job.message = REMOVED_ACCOUNT.into();
                }
                job.group_state = "cancelled".into();
                job.group_error = None;
                // Save cancellation before clearing its clock's job reference.
                self.save_job(host, index).await?;
                self.settle_removed_cycle_job(host, index).await?;
            }
            let mut record = self.cycle_store.get(&id).unwrap().clone();
            if record.paused_reason.as_deref() != Some(REMOVED_ACCOUNT)
                || record.job_id.is_some()
            {
                record.job_id = None;
                record.paused_reason = Some(REMOVED_ACCOUNT.into());
                record.error = None;
                self.cycle_store.put(id, record);
                self.save_cycle(host).await?;
            }
        }
        Ok(())
    }

    async fn settle_removed_cycle_job(
        &mut self,
        host: &HostClient,
        index: usize,
    ) -> Result<(), PluginFault> {
        let job = &self.jobs[index].0;
        let mut record = self.cycle_store.get(&job.account_id).unwrap().clone();
        if record.job_id.is_none() || record.job_id.as_deref() == Some(job.id.as_str()) {
            record.job_id = None;
            record.paused_reason = Some(REMOVED_ACCOUNT.into());
            record.error = None;
            self.cycle_store.put(job.account_id.clone(), record);
            self.save_cycle(host).await?;
        }
        self.jobs[index].0.cycle.as_mut().unwrap().settled = true;
        self.save_job(host, index).await
    }

    pub(super) async fn reconcile_cycle_jobs(
        &mut self,
        host: &HostClient,
    ) -> Result<(), PluginFault> {
        let candidates: Vec<_> = self
            .jobs
            .iter()
            .enumerate()
            .filter(|(_, (job, _))| job.cycle_unsettled())
            .map(|(index, _)| index)
            .collect();
        for index in candidates {
            if self.deadline.is_some() && self.remaining() < Duration::from_secs(8) {
                break;
            }
            let job = self.jobs[index].0.clone();
            let mut record = self
                .cycle_store
                .get(&job.account_id)
                .cloned()
                .ok_or_else(|| fault("自动循环任务缺少账号时钟，请保留报告并核对状态"))?;
            if job.status == "cancelled" && job.group_state == "cancelled" {
                self.settle_removed_cycle_job(host, index).await?;
                continue;
            }
            if record.job_id.as_deref() != Some(job.id.as_str()) {
                // A changed due timestamp is the durable receipt for this completed round.
                if record.next_check_at != Some(job.cycle.as_ref().unwrap().due_at) {
                    self.jobs[index].0.cycle.as_mut().unwrap().settled = true;
                    self.save_job(host, index).await?;
                    continue;
                }
                if record.job_id.is_some() {
                    return Err(fault("账号自动循环存在冲突任务，已停止调度"));
                }
                record.job_id = Some(job.id.clone());
                self.cycle_store.put(job.account_id.clone(), record.clone());
                self.save_cycle(host).await?;
            }
            if job.active() {
                continue;
            }
            if !matches!(job.verdict.as_str(), "degraded" | "no_match") || job.status != "completed"
            {
                let interval = if record.last_verdict == "degraded" {
                    job.cycle.as_ref().unwrap().degraded_interval_minutes
                } else {
                    job.cycle.as_ref().unwrap().normal_interval_minutes
                };
                let from = now()
                    .max(job.finished_at.unwrap_or_default())
                    .max(job.cycle.as_ref().unwrap().due_at);
                record.next_check_at = Some(from.saturating_add(u64::from(interval) * 60_000));
                record.job_id = None;
                record.error = Some(job.message.clone());
                self.cycle_store.put(job.account_id.clone(), record);
                self.save_cycle(host).await?;
                self.jobs[index].0.cycle.as_mut().unwrap().settled = true;
                self.save_job(host, index).await?;
                continue;
            }
            if job.group_state == "moved" {
                self.settle_cycle_job(host, index).await?;
            } else if job.cycle.as_ref().unwrap().next_action_at <= now()
                && job.cycle.as_ref().unwrap().action_attempts <= job.config.failure_retries
            {
                self.move_cycle_job(host, index, self.deadline).await?;
            }
        }
        Ok(())
    }

    async fn move_cycle_job(
        &mut self,
        host: &HostClient,
        index: usize,
        deadline: Option<tokio::time::Instant>,
    ) -> Result<(), PluginFault> {
        let job = self.jobs[index].0.clone();
        let cycle = job.cycle.as_ref().unwrap();
        let target = if job.verdict == "degraded" {
            vec![cycle.degraded_group_id.clone()]
        } else {
            cycle.normal_groups.clone()
        };
        self.jobs[index].0.group_state = "attempting".into();
        self.save_job(host, index).await?;
        let action = async {
            Self::action_account(host, &job).await?;
            if !all_exist(&target, &host::groups(host).await?) {
                return Err(fault("配置的目标分组已不存在，请修正自动循环分组设置"));
            }
            let current = host::account_groups(host, &job.account_id).await?;
            if group_set(&current) != group_set(&target) {
                if group_set(&current) != group_set(&cycle.expected_groups) {
                    return Err(fault("CPR当前分组已被修改，自动移组暂停，请核对账号"));
                }
                host::admin(
                    host,
                    "POST",
                    "/api/admin/accounts/batch-update",
                    Some(json!({"accountIds":[job.account_id],"groupIds":target})),
                )
                .await?;
                if group_set(&host::account_groups(host, &job.account_id).await?)
                    != group_set(&target)
                {
                    return Err(fault("自动循环移组后校验未通过"));
                }
            }
            Self::action_account(host, &job).await?;
            Ok::<_, PluginFault>(())
        };
        let result = if let Some(deadline) = deadline {
            match tokio::time::timeout_at(deadline - Duration::from_millis(500), action).await {
                Ok(result) => result,
                Err(_) => {
                    self.loaded = false;
                    return Err(fault("归组操作超过维护预算，下次调度先重新核对实际分组"));
                }
            }
        } else {
            action.await
        };
        match result {
            Ok(()) => {
                self.jobs[index].0.group_state = "moved".into();
                self.jobs[index].0.group_error = None;
                self.save_job(host, index).await?;
                self.settle_cycle_job(host, index).await
            }
            Err(error) => {
                let current = &mut self.jobs[index].0;
                current.group_state = "failed".into();
                current.group_error = Some(error.message.clone());
                let cycle = current.cycle.as_mut().unwrap();
                cycle.action_attempts = cycle.action_attempts.saturating_add(1);
                cycle.next_action_at = now()
                    .saturating_add(u64::from(current.config.retry_delay_seconds.max(30)) * 1000);
                let mut record = self.cycle_store.get(&job.account_id).unwrap().clone();
                record.error = Some(error.message);
                record.last_verdict = if job.verdict == "degraded" {
                    "degraded"
                } else {
                    "healthy"
                }
                .into();
                record.last_result_at = job.finished_at;
                self.cycle_store.put(job.account_id, record);
                self.save_cycle(host).await?;
                self.save_job(host, index).await
            }
        }
    }

    async fn settle_cycle_job(
        &mut self,
        host: &HostClient,
        index: usize,
    ) -> Result<(), PluginFault> {
        let job = &self.jobs[index].0;
        let cycle = job.cycle.as_ref().unwrap();
        let mut record = self.cycle_store.get(&job.account_id).unwrap().clone();
        if record.job_id.as_deref() == Some(job.id.as_str()) {
            record.last_verdict = if job.verdict == "degraded" {
                "degraded"
            } else {
                "healthy"
            }
            .into();
            record.last_result_at = job.finished_at;
            let interval = if job.verdict == "degraded" {
                cycle.degraded_interval_minutes
            } else {
                cycle.normal_interval_minutes
            };
            let from = now()
                .max(job.finished_at.unwrap_or_default())
                .max(cycle.due_at);
            record.next_check_at = Some(from.saturating_add(u64::from(interval) * 60_000));
            record.job_id = None;
            record.error = None;
            self.cycle_store.put(job.account_id.clone(), record);
            self.save_cycle(host).await?;
        }
        self.jobs[index].0.cycle.as_mut().unwrap().settled = true;
        self.save_job(host, index).await
    }

    pub async fn retry_cycle_group(
        &mut self,
        host: &HostClient,
        index: usize,
    ) -> Result<(), PluginFault> {
        if !self.jobs[index].0.cycle_unsettled() || self.jobs[index].0.active() {
            return Err(fault("此自动循环没有待重试的分组操作"));
        }
        if let Some(config) = &self.control.config.cycle {
            let account_id = self.jobs[index].0.account_id.clone();
            let normal = config.normal_groups(&account_id);
            let cycle = self.jobs[index].0.cycle.as_mut().unwrap();
            cycle.normal_groups = normal;
            cycle.degraded_group_id = config.degraded_group_id.clone();
            cycle.action_attempts = 0;
            cycle.next_action_at = 0;
        }
        self.move_cycle_job(host, index, None).await
    }
}

#[cfg(test)]
mod tests {
    use super::first_due;

    #[test]
    fn first_check_uses_enable_time_for_existing_and_added_time_for_new_accounts() {
        assert_eq!(
            first_due(Some(1000), 10_000, 20_000, true, 30),
            Some(1_810_000)
        );
        assert_eq!(
            first_due(Some(15_000), 10_000, 20_000, true, 30),
            Some(1_815_000)
        );
        assert_eq!(
            first_due(Some(1000), 10_000, 20_000, false, 30),
            Some(1_820_000)
        );
        assert_eq!(first_due(None, 10_000, 20_000, true, 30), None);
    }
}
