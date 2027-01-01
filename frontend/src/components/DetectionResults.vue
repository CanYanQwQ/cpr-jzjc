<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { ChevronRight, CircleAlert, CircleCheck, ListChecks, LoaderCircle, RefreshCw, RotateCcw, ScrollText, X } from '@lucide/vue'
import { ZButton } from '@codex-proxy/ui/button'
import { ZSelect } from '@codex-proxy/ui/select'
import TriggerDetails from './TriggerDetails.vue'
import { api, date, percent, verdict } from '../api'
import { normalGroups } from '../schedules'
import { staticPreview } from '../static-preview'
import { detectionMethodLabels, detectionMethodsOf, detectionModel, manualDetectionMethods, manualMethodOf, usesDetectionMethod } from '../types'
import type { AudioSignal, Config, DetectionConfig, Group, Job, ManualDetectionMethod, Report } from '../types'

const props = defineProps<{ jobs: Job[]; initialId?: string; initialMethod: ManualDetectionMethod; groups: Group[]; busy: boolean; pending: string; cycleEnabled: boolean; detail: (report: Report) => string; when: (value?: number | null) => string }>()
const emit = defineEmits<{ close: []; retryDisable: [id: string]; retryGroup: [id: string] }>()
const uid = useId(), panel = ref<HTMLElement>()
const method = ref<ManualDetectionMethod>(props.initialMethod), selectedId = ref(props.initialId ?? '')
const report = ref<Report>(), loading = ref(false), error = ref(''), roundIndex = ref(0), showAllModels = ref(false)
let read = 0
const methodLabel = (value: ManualDetectionMethod) => ({ fingerprint: '指纹', candy: '糖果', pelican: '鹈鹕' })[value]
const records = computed(() => props.jobs.filter(job => manualMethodOf(job.detectionMethod) === method.value))
const recordOptions = computed(() => records.value.map(job => ({ value: job.id, label: `${date(job.finishedAt || job.createdAt)} · ${resultLabel(job)}${job.plan ? ' · ' + job.plan.name : ''}` })))
const currentJob = computed(() => props.jobs.find(job => job.id === selectedId.value))
const currentRound = computed(() => report.value?.rounds[roundIndex.value])
const roundMethod = computed(() => currentRound.value?.method ?? report.value?.config.detectionMethod)
const removedAudio = computed(() => !!report.value && (usesDetectionMethod(report.value.config,'audio') || report.value.rounds.some(round => round.method==='audio' || round.audio != null)))
const isActive = (value: string) => ['queued', 'running'].includes(value)
const shownVerdict = (job: Job | Report) => job.status === 'completed' ? job.verdict : job.status
const verdictTone = (value: string) => ({ degraded:'danger', suspected:'warning', low_confidence:'warning', inconclusive:'neutral', no_match:'success', queued:'info', running:'primary', failed:'warning', interrupted:'warning', cancelled:'neutral' } as Record<string,string>)[value] || 'neutral'
function resultLabel(job: Job | Report) {
  return method.value === 'pelican' && job.status === 'completed' ? '已生成，待人工查看' : verdict(shownVerdict(job))
}
watch(() => [props.initialMethod, props.initialId] as const, ([next, id]) => {
  method.value = next
  selectedId.value = id ?? ''
})
watch([method, records], () => {
  if (!records.value.some(job => job.id === selectedId.value)) selectedId.value = records.value[0]?.id ?? ''
}, { immediate: true })
async function load() {
  const epoch = ++read, id = selectedId.value
  loading.value = !!id; error.value = ''
  if (!id) { report.value = undefined; return }
  try {
    const value = await api.report(id)
    if (epoch !== read) return
    const same = report.value?.id === id
    const followLatest = same && roundIndex.value >= (report.value?.rounds.length ?? 0) - 1
    report.value = value
    roundIndex.value = followLatest ? Math.max(0,value.rounds.length-1) : same ? Math.min(roundIndex.value, Math.max(0, value.rounds.length - 1)) : 0
    if (!same) showAllModels.value = false
  } catch (e) {
    if (epoch === read) error.value = (e as Error).message
  } finally { if (epoch === read) loading.value = false }
}
watch(selectedId, () => { report.value = undefined; void load() }, { immediate: true })
watch(() => {
  const job = currentJob.value
  return job ? { id:job.id, version:[job.attemptCount, job.roundCount, job.testResults?.length, job.status, job.verdict, job.disableState, job.groupState, job.triggerGroupVerified].join(':') } : undefined
}, (current, previous) => {
  if (current && previous && current.id === previous.id && current.version !== previous.version) void load()
})
function tabKey(event: KeyboardEvent, index: number) {
  const next = event.key === 'ArrowRight' ? (index + 1) % 3 : event.key === 'ArrowLeft' ? (index + 2) % 3 : event.key === 'Home' ? 0 : event.key === 'End' ? 2 : -1
  if (next < 0) return
  event.preventDefault()
  method.value = manualDetectionMethods[next]
  const buttons = (event.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLButtonElement>('[role=tab]')
  buttons?.[next]?.focus()
}
onMounted(() => nextTick(() => panel.value?.focus({ preventScroll: true })))
onUnmounted(() => { read++ })

const groupName = (id: string) => props.groups.find(group => group.id === id)?.name || id
const groupNames = (ids: string[]) => ids.map(groupName).join('、')
const restoreLabel = (config: Config, original?: string[]) => config.restoreOriginal
  ? (original ? `原分组（${groupNames(original) || '未分组'}）` : '各账户原分组') : groupNames(normalGroups(config))
const sourceLabel = (value: Report) => value.source === 'error_code'
  ? `日志触发${value.trigger?.code ? ' '+value.trigger.code : ''}`
  : ({ cycle:'自动循环', schedule:'定时', passive:'被动触发', manual:'手动' } as Record<string,string>)[value.source ?? 'manual'] || value.source
const methodNames = (config: DetectionConfig) => detectionMethodsOf(config).map(value => detectionMethodLabels[value]).join(' → ')
const checkModels = (config: DetectionConfig) => {
  const methods = new Set(detectionMethodsOf(config))
  if (config.confirmationMethod) methods.add(config.confirmationMethod)
  const values = [...methods].map(value => detectionModel(config, value))
  return new Set(values).size === 1 ? values[0] : [...methods].map(value => `${detectionMethodLabels[value]} · ${detectionModel(config, value)}`).join('，')
}
const detailText = computed(() => {
  const value = report.value, job = currentJob.value
  if (!value) return ''
  return props.detail(job ? {...value, progress:job.progress, roundAttempts:job.roundAttempts, message:job.message} : value)
})
const reportTop = computed(() => {
  const score = report.value?.rounds.slice().reverse().find(round => round.score != null)?.score
  return score ? { model:score.prediction, label:score.results.find(row => row.model === score.prediction)?.label || score.prediction, probability:score.probability } : undefined
})
const reportDegraded = computed(() => new Set(report.value?.config.degradedModels ?? []))
const thresholdShown = computed(() => { const value = report.value?.config.degradedPercent ?? 0; return value > 0 && value < 100 })
const sortedResults = computed(() => [...(currentRound.value?.score?.results ?? [])].sort((a,b) => (b.probability ?? b.score ?? 0) - (a.probability ?? a.score ?? 0)))
const rankingOnly = computed(() => currentRound.value?.score != null && currentRound.value.score.probability == null)
const shownResults = computed(() => showAllModels.value ? sortedResults.value : sortedResults.value.filter((row,index) => index < 8 || reportDegraded.value.has(row.model)))
const hiddenModels = computed(() => sortedResults.value.length - sortedResults.value.filter((row,index) => index < 8 || reportDegraded.value.has(row.model)).length)
function barWidth(row: { probability: number | null; score?: number }) {
  if (row.probability != null) return row.probability * 100
  const scores = sortedResults.value.map(result => result.score ?? 0), max = Math.max(...scores), min = Math.min(...scores)
  return max > min ? ((row.score ?? 0) - min) / (max - min) * 100 : 0
}
const audioLabels: Record<AudioSignal, string> = {
  unsupported:'模型明确拒绝音频输入，计入降智确认轮数。', too_short:'上游返回 audio_too_short（音频太短），判为未降智。',
  accepted:'上游完整回复 AUDIO，判为未降智。', not_detected:'模型回复 NONE，未识别到音频附件。计入降智确认轮数。',
}
const preview = computed(() => roundMethod.value === 'pelican' && currentRound.value?.output ? staticPreview(currentRound.value.output) : '')
const snapshot = computed(() => {
  const value = report.value, config = value?.config
  if (!value || !config) return []
  const diagnostic = method.value === 'pelican' || (method.value === 'candy' && value.source === 'manual')
  const rows: [string, string | number][] = [
    ...(value.plan ? [['定时计划', value.plan.name], ['计量 Key', config.keyId], ['并行上限', config.maxConcurrency]] as [string,string|number][] : []),
    ['检测顺序', methodNames(config)], ['请求模型', checkModels(config)], ['确认复检', config.confirmationMethod ? detectionMethodLabels[config.confirmationMethod] : '不要求'],
    ['单次请求超时', `${config.timeoutSeconds} 秒`],
    ['检测次数', value.testCount ?? '旧版记录'],
  ]
  if (method.value !== 'pelican' && value.testCount) rows.push(['正常检测次数', method.value === 'candy' ? config.candyNormalTests ?? 2 : config.fingerprintNormalTests ?? 2],
    ['降智恢复次数', method.value === 'candy' ? config.candyRecoveryTests ?? 3 : config.fingerprintRecoveryTests ?? 3])
  if (diagnostic) rows.push(['账号处理', '仅诊断，不移组、不停用、不恢复、不改自动循环计时'])
  else if (value.cycle) rows.push(['调度方式', '逐账号自动循环'], ['检测前移组', '不移组，保持 CPR 当前分组'],
    ['明确正常后归入', groupNames(value.cycle.normalGroups)], ['确认降智后归入', groupName(value.cycle.degradedGroupId)], ['本轮原定到期时间', date(value.cycle.dueAt)])
  else rows.push(['检测前移组', config.moveBeforeDetection ? groupName(config.pendingGroupId) : '关闭'],
    ['未降智自动移回', config.autoRestore || value.plan?.autoRestore ? restoreLabel(config, value.originalGroupIds) : '关闭'],
    ['确认降智后停用', config.autoDisable ? '是' : '否'], ['降智移组', config.targetGroupId && (value.testCount || config.autoMoveGroup) ? groupName(config.targetGroupId) : '关闭'])
  if (usesDetectionMethod(config, 'fingerprint')) rows.push(
    ['指纹推理强度', config.reasoningEffort || '默认'], ['温度', config.temperature ?? '默认'], ['最大输出', `${config.maxOutputTokens} tokens`],
    ['降智判定阈值', `${config.degradedPercent}%`], ['低置信度阈值', `${config.lowConfidencePercent}%`], ['低置信度复测', `${config.lowConfidenceRetries} 次`],
    ['每轮挑战数', `${config.challengesPerRound ?? 1} 个`], ['连续确认轮数', `${config.confirmationRounds} 轮`], ['降智模型', config.degradedModels.join('、')],
    ['失败后重试', `${config.failureRetries} 次`], ['复测与重试间隔', `${config.retryDelaySeconds} 秒`],
    ['请求被拒绝后', config.requestRejectedAction === 'disable' ? '停止账户调度' : '保留调度'], ['检测器版本', value.bankCommit?.slice(0,12) || '—'],
    ['lm-detector 提交', value.engineCommit?.slice(0,12) || '—'])
  return rows
})
function diagText(value: NonNullable<Report['attempts'][number]['diagnostics']>) {
  const bytes = (size: number) => size < 100 ? `${size} B` : `${(size/1024).toFixed(1)} KB`
  return `耗时 ${(value.elapsedMs/1000).toFixed(1)} 秒${value.outputBytes != null ? ` · 正文 ${bytes(value.outputBytes)}` : ''} · 流数据 ${bytes(value.receivedBytes)}${value.budgetMs != null ? ` · 本次请求窗口 ${(value.budgetMs/1000).toFixed(1)} 秒` : ''}`
}
</script>

<template>
  <section ref="panel" class="detection-results" role="region" aria-label="检测结果详情" tabindex="-1" @keydown.esc.stop.prevent="emit('close')">
    <div class="result-navigation">
      <div class="result-tabs" role="tablist" aria-label="检测类型">
        <button v-for="(value,index) in manualDetectionMethods" :id="uid+'-'+value" :key="value" type="button" role="tab"
          :aria-selected="method===value" :tabindex="method===value ? 0 : -1" :aria-controls="uid+'-content'"
          @click="method=value" @keydown="tabKey($event,index)">{{ methodLabel(value) }}</button>
      </div>
      <ZButton size="small" variant="text" aria-label="收起结果" @click="emit('close')"><template #icon><X :size="14" /></template>收起结果</ZButton>
    </div>
    <div :id="uid+'-content'" class="result-content" role="tabpanel" :aria-labelledby="uid+'-'+method">
      <div class="result-record-control">
        <ZSelect v-if="records.length" v-model="selectedId" :options="recordOptions" aria-label="检测记录" />
        <span v-else class="help">此账号尚无{{ methodLabel(method) }}检测记录。</span>
        <ZButton v-if="selectedId" size="small" :aria-busy="loading" @click="load"><template #icon><LoaderCircle v-if="loading" :size="14" class="spin" /><RefreshCw v-else :size="14" /></template>刷新结果</ZButton>
      </div>
      <p v-if="loading && !report" class="loading-line" role="status"><LoaderCircle :size="14" class="spin" />正在读取检测结果…</p>
      <p v-if="error" class="notice tone-warning" role="alert">读取结果失败。{{ error }}</p>
      <div v-if="report" class="rpt">
        <section class="rpt-summary">
          <div class="rpt-who">
            <div class="rpt-who-text"><b>{{ report.accountName }}</b><span class="rpt-who-meta"><span class="src-pill" :class="'src-'+(report.source || 'manual')">{{ sourceLabel(report) }}{{ report.plan ? ' · '+report.plan.name : '' }}</span><span class="mono">{{ report.accountId }}</span></span></div>
          </div>
          <div class="rpt-verdict" :class="'tone-'+verdictTone(shownVerdict(report))">
            <div class="rpt-verdict-main"><span class="rpt-caption">检测结论</span><span class="pill dot" :class="['tone-'+verdictTone(shownVerdict(report)), {pulse:isActive(report.status)}]">{{ resultLabel(report) }}</span></div>
            <div v-if="reportTop" class="rpt-metric"><span class="rpt-caption">最高候选</span><strong class="mono" :class="{ 'text-danger':reportDegraded.has(reportTop.model) }">{{ reportTop.label }}</strong></div>
            <div v-if="reportTop" class="rpt-metric"><span class="rpt-caption">置信度</span><strong class="tabular">{{ reportTop.probability == null ? '仅排名' : percent(reportTop.probability) }}</strong></div>
            <div v-if="detailText" class="rpt-status" :class="report.status==='failed' ? 'text-warning' : /失败/.test(report.message) ? 'text-danger' : ''" role="status">{{ detailText }}</div>
          </div>
          <dl class="rpt-facts">
            <div><dt>请求模型</dt><dd class="mono request-models">{{ checkModels(report.config) }}</dd></div>
            <div><dt>检测顺序</dt><dd>{{ methodNames(report.config) }}</dd></div>
            <div v-if="report.config.confirmationMethod"><dt>确认复检</dt><dd>{{ detectionMethodLabels[report.config.confirmationMethod] }}</dd></div>
            <div v-if="report.triggerGroupVerified"><dt>检测前已移入</dt><dd>{{ groupName(report.config.pendingGroupId) }}</dd></div>
            <div v-if="report.cycle && report.groupState==='moved'"><dt>已归入 CPR 分组</dt><dd>{{ report.verdict==='degraded' ? groupName(report.cycle.degradedGroupId) : groupNames(report.cycle.normalGroups) }}</dd></div>
            <div v-else-if="report.verdict==='no_match' && report.groupState==='moved'"><dt>已移回</dt><dd>{{ restoreLabel(report.config,report.originalGroupIds) }}</dd></div>
            <div v-if="report.testCount"><dt>检测次数</dt><dd><template v-if="method==='pelican'">1 次（固定生成）</template><template v-else>{{ report.testResults?.length ?? 0 }} / {{ report.testCount }} 次</template></dd></div>
            <div><dt>检测轮次</dt><dd>{{ report.rounds.length }} 轮</dd></div>
            <div><dt>采样尝试</dt><dd>{{ report.attempts.length }} 次</dd></div>
            <div v-if="usesDetectionMethod(report.config,'fingerprint')"><dt>指纹库</dt><dd class="mono">{{ report.bankCommit?.slice(0,12) || '—' }}</dd></div>
            <div><dt>{{ report.finishedAt ? '完成时间' : '创建时间' }}</dt><dd :title="date(report.finishedAt || report.createdAt)">{{ when(report.finishedAt || report.createdAt) }}</dd></div>
          </dl>
        </section>
        <p v-if="method==='pelican' || (method==='candy' && report.source==='manual')" class="help">此项仅供诊断：不移组、不停用、不恢复账号，也不改变自动循环计时。</p>
        <div v-if="report.testResults?.length" class="test-results" aria-label="每次检测结论">
          <span v-for="test in report.testResults" :key="test.index" class="pill" :class="'tone-'+verdictTone(test.verdict)" :title="test.error || date(test.finishedAt)">第 {{ test.index }} 次 · {{ test.error ? '请求失败' : verdict(test.verdict) }}</span>
        </div>
        <TriggerDetails v-if="report.trigger" :trigger="report.trigger" :source="report.source" :when="when(report.trigger.observedAt)" />
        <div v-if="report.disableState==='failed'" class="notice tone-danger rpt-action"><CircleAlert :size="16" /><span>关闭调度操作失败：{{ report.disableError || '请检查宿主状态' }}</span><ZButton v-if="!cycleEnabled && !removedAudio" size="small" :disabled="busy" :loading="pending==='retry-disable'" @click="emit('retryDisable',report.id)"><template #icon><RotateCcw :size="13" /></template>重试关闭调度</ZButton></div>
        <div v-if="report.groupState==='failed'" class="notice tone-danger rpt-action"><CircleAlert :size="16" /><span>移组操作失败：{{ report.groupError || '请检查宿主状态' }}</span><ZButton v-if="(!cycleEnabled || report.source==='cycle') && !removedAudio" size="small" :disabled="busy" :loading="pending==='retry-group'" @click="emit('retryGroup',report.id)"><template #icon><RotateCcw :size="13" /></template>重试移入分组</ZButton></div>
        <section class="rpt-section">
          <dl v-if="report.methodResults?.length" class="rpt-kv"><div v-for="(result,index) in report.methodResults" :key="index"><dt>{{ result.confirmation ? '复检 · ' : '' }}{{ detectionMethodLabels[result.method] }}</dt><dd>{{ result.message }}</dd></div></dl>
          <div class="rpt-section-head">
            <h3>{{ roundMethod==='pelican' ? '鹈鹕静态预览' : roundMethod==='candy' ? '糖果答题结果' : roundMethod==='audio' ? '音频检测依据（已移除）' : roundMethod==='top_p' ? '上游 top_p' : currentRound && !currentRound.score ? '旧版检测记录' : rankingOnly ? '模型排名' : '模型概率' }}</h3>
            <span v-if="currentRound?.score" class="rpt-families"><span v-for="family in currentRound.score.families" :key="family.family" class="pill tone-neutral">{{ family.display_name }} <b>{{ percent(family.probability) }}</b></span></span>
            <ZSelect v-if="report.rounds.length" v-model="roundIndex" class="rpt-round" :options="report.rounds.map((round,index)=>({value:index,label:`${round.testIndex ? '第'+round.testIndex+'次 · ' : ''}第${round.number}轮 · ${round.confirmation ? '复检 · ' : ''}${verdict(round.verdict)} · ${date(round.finishedAt)}`}))" aria-label="检测轮次" />
          </div>
          <p v-if="roundMethod==='audio'" class="help">音频检测功能已移除，以下仅展示这条记录保存的历史依据。</p>
          <p v-if="currentRound?.error" class="notice tone-warning" role="status">{{ currentRound.error }}</p>
          <template v-if="currentRound?.score">
            <div class="prob-list"><div v-for="(result,index) in shownResults" :key="result.model" class="prob-row" :class="{top:index===0,degraded:reportDegraded.has(result.model)}">
              <span class="prob-name"><span class="mono" :title="result.model">{{ result.label }}</span><span v-if="reportDegraded.has(result.model)" class="pill sm tone-danger">降智模型</span></span>
              <span class="prob-bar" aria-hidden="true"><i :style="{width:barWidth(result)+'%'}" /><s v-if="reportDegraded.has(result.model) && thresholdShown && !rankingOnly" :style="{left:report.config.degradedPercent+'%'}" /></span>
              <b class="prob-value tabular">{{ result.probability != null ? percent(result.probability) : (result.score ?? 0).toFixed(2) }}</b>
            </div></div>
            <div class="prob-foot"><span class="help">标红为本条记录配置的降智模型<template v-if="rankingOnly">；本轮少于 3 个有效回答，显示 lm-detector 排名分（{{ currentRound.score.reason || '无校准置信度' }}）</template><template v-else-if="thresholdShown">，竖线为降智判定阈值 {{ report.config.degradedPercent }}%</template>。</span><button v-if="hiddenModels>0" type="button" class="link-button" :aria-expanded="showAllModels" @click="showAllModels=!showAllModels">{{ showAllModels ? '收起' : `显示全部 ${sortedResults.length} 个模型` }}</button></div>
          </template>
          <template v-else-if="roundMethod==='pelican'">
            <iframe v-if="preview" :key="report.id+'-'+roundIndex" class="static-preview" title="鹈鹕静态预览" sandbox="" referrerpolicy="no-referrer" :srcdoc="preview" />
            <p v-else class="rpt-empty">此轮尚无可预览的 HTML。</p>
            <p class="help">只显示静态 HTML、CSS 和 SVG 动画；脚本、外部资源与导航已禁用。</p>
          </template>
          <template v-else-if="roundMethod==='candy' && currentRound">
            <p class="candy-answer">识别答案：<b>{{ currentRound.answer ?? '未取得有效答案' }}</b><span class="help">标准答案：21</span></p>
            <pre v-if="currentRound.output" class="result-output">{{ currentRound.output }}</pre>
            <p v-else class="rpt-empty">此轮没有保存回答原文。</p>
          </template>
          <div v-else-if="currentRound?.audio" class="rpt-empty">{{ audioLabels[currentRound.audio] }}</div>
          <div v-else-if="roundMethod==='top_p' && currentRound" class="rpt-empty">{{ currentRound.topP == null ? '上游未返回有效的 top_p 数值' : `top_p = ${currentRound.topP}` }}</div>
          <div v-else-if="currentRound" class="rpt-empty">此轮没有模型指纹评分，旧版记录可能未保存回答原文。</div>
          <div v-else class="rpt-empty">尚无完整轮次结果。</div>
          <details v-if="currentRound?.output && roundMethod!=='candy'" class="rpt-json disclosure"><summary>{{ roundMethod==='pelican' ? '完整源码' : '回答原文' }}</summary><pre>{{ currentRound.output }}</pre></details>
        </section>
        <div class="rpt-folds">
          <details class="rpt-fold"><summary><ChevronRight :size="15" class="fold-caret" /><ScrollText :size="15" /><span>配置快照与版本</span><span class="fold-meta mono">{{ report.bankCommit?.slice(0,7) }}</span></summary><div class="fold-body">
            <dl class="rpt-kv grid"><div v-for="[key,value] in snapshot" :key="key"><dt>{{ key }}</dt><dd>{{ value }}</dd></div></dl>
            <details class="rpt-json disclosure"><summary>原始 JSON</summary><pre>{{ JSON.stringify({plan:report.plan,config:report.config,bankHash:report.bankHash,bankCommit:report.bankCommit,engineCommit:report.engineCommit},null,2) }}</pre></details>
          </div></details>
          <details class="rpt-fold" :open="report.status==='failed'">
            <summary><ChevronRight :size="15" class="fold-caret" /><ListChecks :size="15" /><span>请求记录（{{ report.attempts.length }}）</span><span v-if="report.attempts.some(attempt=>attempt.error)" class="fold-meta text-danger">失败 {{ report.attempts.filter(attempt=>attempt.error).length }} 次</span></summary>
            <ol class="attempt-list fold-body"><li v-for="(attempt,index) in report.attempts" :key="index" class="attempt" :class="{failed:!!attempt.error}">
              <span class="attempt-icon"><CircleAlert v-if="attempt.error" :size="15" /><CircleCheck v-else :size="15" /></span>
              <div class="attempt-main"><div class="attempt-line"><span class="attempt-result">{{ attempt.error || (attempt.diagnostics?.audio ? audioLabels[attempt.diagnostics.audio] : attempt.diagnostics?.partial ? '已接纳部分结果（样本校验通过）' : '有效样本') }}</span><time>{{ date(attempt.at) }}</time></div>
                <div v-if="attempt.diagnostics?.method" class="attempt-meta"><span>{{ detectionMethodLabels[attempt.diagnostics.method] }}</span><span v-if="attempt.diagnostics.topP!=null">top_p = {{ attempt.diagnostics.topP }}</span></div>
                <div v-if="attempt.diagnostics?.failure" class="attempt-meta"><span v-if="attempt.diagnostics.failure.classification">失败分类 · <code>{{ attempt.diagnostics.failure.classification }}</code></span><span v-if="attempt.diagnostics.failure.code">错误码 · <code>{{ attempt.diagnostics.failure.code }}</code></span><span v-if="attempt.diagnostics.failure.httpStatus!=null">HTTP · {{ attempt.diagnostics.failure.httpStatus }}</span><span v-if="attempt.diagnostics.failure.retryAfterMs!=null">上游重试等待 · {{ Math.ceil(attempt.diagnostics.failure.retryAfterMs/1000) }} 秒</span></div>
                <div class="attempt-meta"><code class="mono selectable">{{ attempt.requestId || '未取得请求ID' }}</code><span v-if="attempt.diagnostics">{{ diagText(attempt.diagnostics) }}</span></div>
              </div>
            </li></ol>
          </details>
        </div>
      </div>
    </div>
  </section>
</template>
