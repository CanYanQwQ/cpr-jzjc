export interface Filter { plan: string; plans: string[]; status: string; group: string; groups: string[]; keyword: string }
export type TriggerCode = number | string
export type AudioSignal = 'too_short' | 'accepted' | 'unsupported' | 'not_detected'
export type ManualDetectionMethod = 'fingerprint' | 'candy' | 'pelican'
export type AutoDetectionMethod = 'fingerprint' | 'candy'
export type DetectionMethod = ManualDetectionMethod | 'audio' | 'top_p'
export const manualDetectionMethods: ManualDetectionMethod[] = ['fingerprint', 'candy', 'pelican']
export const manualMethodOf = (method?: DetectionMethod): ManualDetectionMethod =>
  method === 'candy' || method === 'pelican' ? method : 'fingerprint'
export const detectionMethodLabels: Record<DetectionMethod, string> = {
  fingerprint: '指纹检测', candy: '糖果检测', pelican: '鹈鹕检测', audio: '音频检测（已移除）', top_p: 'top_p 检测'
}
// requestModel is the fingerprint model in existing settings and backups.
export const detectionModel = (config: DetectionConfig, method: DetectionMethod) =>
  method === 'fingerprint' || method === 'candy' || method === 'pelican' ? config.requestModel : 'gpt-6.3-astra'
export const detectionMethodsOf = (config: DetectionConfig | null | undefined): DetectionMethod[] =>
  config?.detectionMethods?.length ? config.detectionMethods : [config?.detectionMethod ?? 'fingerprint']
export const usesDetectionMethod = (config: DetectionConfig, method: DetectionMethod) =>
  detectionMethodsOf(config).includes(method) || config.confirmationMethod === method
export interface PassiveRule {
  model: string;
  safety: 'auto' | 'disabled' | 'missing' | 'disabled_or_missing' | 'off';
  httpTopP: number | null;
  wsTopP: number | null;
}
export interface PassiveAccount {
  accountId: string; requestId: string; model: string; at: number; reason: string
  matched: boolean | null; inScope: boolean
  normalCount: number; abnormalCount: number
  signals: { websocket: boolean; safety: boolean | null; trustedHttp: boolean; topP: number | null; explicit: boolean; responseModel?: string; fasterModel?: string }
}
export interface PassiveStatus { accounts: PassiveAccount[]; dropped: number; scopePending?: boolean }
export interface Config {
  cycle?: CycleConfig;
  fingerprintNormalTests?: number; fingerprintRecoveryTests?: number;
  candyNormalTests?: number; candyRecoveryTests?: number;
  reviewAudioRemoved?: boolean;
  triggerPaused?: boolean;
  passive?: { enabled: boolean; plans: string[]; groups: string[]; rules: PassiveRule[] };
  requestModel: string; keyId: string; temperature: number | null; reasoningEffort: string; maxOutputTokens: number; timeoutSeconds: number;
  degradedModels: string[]; detectionMethod: DetectionMethod; detectionMethods?: DetectionMethod[]; confirmationMethod?: DetectionMethod | null; degradeRule: 'degraded_model' | 'target_mismatch'; normalGroupId: string; normalGroupIds?: string[]; aliases: Record<string, string>; lowConfidencePercent: number; degradedPercent: number; confirmationRounds: number;
  triggerErrorCodes: TriggerCode[]; triggerCooldownMinutes: number; triggerPlans: string[]; triggerGroups: string[]; pendingGroupId: string; moveBeforeDetection: boolean; autoRestore: boolean; restoreOriginal?: boolean; reviewTestGroup?: boolean;
  lowConfidenceRetries: number; failureRetries: number; requestRejectedAction: 'continue' | 'disable'; retryDelaySeconds: number; autoDisable: boolean; autoMoveGroup: boolean; targetGroupId: string; retentionDays: number; retentionPerAccount: number;
  schedules?: SchedulePlan[]; reviewScheduleActions?: boolean; skipDetectConfirm?: boolean; manualRestoreOriginal?: boolean;
  schedule: { enabled: boolean; detectionMethod?: AutoDetectionMethod; kind: string; intervalMinutes: number; time: string; timezone: string; scope: string; accountIds: string[]; filter: Filter };
  autoCheckUpdates: boolean; updateIntervalHours: number; mirrorPrefix: string; maxConcurrency: number; adaptiveConcurrency?: boolean; challengesPerRound: number;
}
export interface CycleConfig {
  enabled: boolean;
  detectionMethod?: AutoDetectionMethod;
  initialDelayMinutes: number;
  normalIntervalMinutes: number;
  degradedIntervalMinutes: number;
  scope: 'all' | 'ids';
  accountIds: string[];
  fallbackGroupId: string;
  degradedGroupId: string;
  accountGroups: Record<string, string[]>;
}
export interface CycleAccount {
  accountId: string;
  state: 'waiting_first' | 'healthy' | 'degraded' | 'queued' | 'running' | 'moving' | 'error' | 'paused';
  lastVerdict: 'unknown' | 'healthy' | 'degraded';
  nextCheckAt: number | null;
  lastResultAt: number | null;
  jobId: string | null;
  error: string | null;
}
export interface CycleStatus {
  enabled: boolean;
  firstEnabledAt: number | null;
  error: string | null;
  accounts: CycleAccount[];
}
export type DetectionConfig = Pick<Config, 'requestModel' | 'detectionMethod' | 'detectionMethods' | 'confirmationMethod'>
export interface SchedulePlan {
  id: string; name: string; priority: number; schedule: Config['schedule']
}
export interface ScheduleState {
  nextDue: number | null; lastRunAt: number | null; error: string | null
  matched: number; submitted: number; busy: number; overlap: number
}
export type ScheduleStates = Record<string, ScheduleState>
export interface Group { id: string; name: string }
export interface Account { addedAt?: number | null; scheduleDuty?: string; originalGroupIds?: string[]; id: string; name: string; email: string | null; provider: string; enabled: boolean; status: string; planType: string | null; groups: { id: string; name: string }[]; supported: boolean }
export interface Model { id: string; label: string; family: string }
export interface Bank { chunks?: number; rawBytes?: number; storedBytes?: number; hash: string; commit: string; builtAt: string; models: Model[]; calibrated?: boolean }
export interface Banks { capacityBytes?: number; active: Bank; previous: Bank | null; builtin: Bank; engineCommit: string; update: { checkedAt: number | null; lastAttemptAt: number | null; error: string | null; available: Bank | null; added: string[]; removed: string[] } }
export interface Progress { stage: string; stageStartedAt: number; updatedAt: number; detail: { nextAt?: number; receivedBytes?: number; outputBytes?: number; reasoningBytes?: number; requestId?: string; round?: number; attempt?: number; challenge?: number; challengeCount?: number; expectedCount?: number } }
export interface ProbeFailure { classification: string | null; code: string | null; retryAfterMs: number | null; httpStatus: number | null }
export interface TestResult { index: number; verdict: string; finishedAt: number; error?: string }
export interface Job { plan?: {id:string;name:string}; detectionMethod?: DetectionMethod; detectionMethods?: DetectionMethod[]; testCount?: number; testResults?: TestResult[]; failure?: ProbeFailure | null; progress?: Progress; nextAt?: number; roundAttempts?: number; attemptLimit?: number; attemptCount: number; id: string; accountId: string; accountName: string; source: string; status: string; verdict: string; message: string; createdAt: number; finishedAt: number | null; roundCount: number; sampleCount: number; consecutive: number; prediction: string | null; probability: number | null; bankHash: string | null; disableState: string; groupState: string; triggerGroupVerified?: boolean; triggerCode?: TriggerCode | null }
export interface TriggerSource { code: TriggerCode; requestId: string | null; message: string | null; observedAt: number }
export interface ErrorTrigger { passive?: boolean; enabled: boolean; codes: TriggerCode[]; since: number | null; checkedAt: number | null; error: string | null; matchedAt: number | null; matchedAccount: string | null; matchedCode: TriggerCode | null; matchedTotal: number }
export interface MethodResult { method: DetectionMethod; verdict: string; confirmation: boolean; message: string }
export interface Report { cycle?: { dueAt: number; normalGroups: string[]; degradedGroupId: string }; originalGroupIds?: string[]; methodResults?: MethodResult[]; testCount?: number; testResults?: TestResult[]; plan?: {id:string;name:string;autoRestore?:boolean}; trigger?: TriggerSource; source?: string; createdAt?: number; finishedAt?: number | null; roundAttempts?: number; progress?: Progress; id: string; accountId: string; accountName: string; status: string; verdict: string; message: string; config: Config; bankHash: string | null; bankCommit: string | null; engineCommit: string; disableState: string; disableError: string | null; groupState: string; triggerGroupVerified?: boolean; groupError: string | null; attempts: { requestId: string | null; at: number; error: string | null; diagnostics?: { audio?: AudioSignal; method?: DetectionMethod; topP?: number; kind: string; elapsedMs: number; receivedBytes: number; outputBytes?: number; reasoningBytes?: number; partial?: boolean; budgetMs: number | null; failure?: ProbeFailure } | null }[]; rounds: { testIndex?: number; output?: string; answer?: number; error?: string; audio?: AudioSignal; method?: DetectionMethod; topP?: number; confirmation?: boolean; number: number; verdict: string; finishedAt: number; score: null | { prediction: string; probability: number | null; decision?: string; rankingScore?: number | null; usedOutputs?: number; reason?: string; results: { model: string; label: string; family: string; probability: number | null; score?: number }[]; families: { family: string; display_name: string; probability: number }[] } }[] }
export interface Bridge { version: number; theme: string; request(input: { method: string; path: string; query?: string; contentType?: string; body?: string }): Promise<{ status: number; contentType: string; body: ArrayBuffer }> }
declare global { interface Window { codexProxyPlugin?: Bridge } }
