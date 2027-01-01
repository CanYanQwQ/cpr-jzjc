<script setup lang="ts">
import { useId } from 'vue'
import type { Config } from '../types'

const config = defineModel<Config>({ required: true })
const uid = useId()
const methods = [
  { label:'指纹', normal:'fingerprintNormalTests', recovery:'fingerprintRecoveryTests' },
  { label:'糖果', normal:'candyNormalTests', recovery:'candyRecoveryTests' },
] as const
</script>

<template>
  <div class="detection-count-settings">
    <div v-for="method in methods" :key="method.normal" class="detection-count-row">
      <strong>{{ method.label }}检测次数</strong>
      <label class="field" :for="uid+'-'+method.normal">
        <span class="field-label">{{ method.label }}正常检测次数</span>
        <input :id="uid+'-'+method.normal" v-model.number="config[method.normal]" class="control" type="number" min="1" max="10" step="1"
          :aria-label="method.label+'正常检测次数'" :aria-describedby="uid+'-help'">
      </label>
      <label class="field" :for="uid+'-'+method.recovery">
        <span class="field-label">{{ method.label }}降智恢复次数</span>
        <input :id="uid+'-'+method.recovery" v-model.number="config[method.recovery]" class="control" type="number" min="1" max="10" step="1"
          :aria-label="method.label+'降智恢复次数'" :aria-describedby="uid+'-help'">
      </label>
    </div>
    <p :id="uid+'-help'" class="help">正常或从未检测的账号默认测2次，已确认降智的账号默认测3次，每项可设1–10次。出错占用次数且不补齐；仅汇总有效结果，任一次降智即判降智，至少一次有效且全部正常才算正常，全部失败保留原结论。指纹每次仍使用原有挑战、置信度、排名与确认逻辑。鹈鹕固定生成1次。</p>
  </div>
</template>

<style scoped>
.detection-count-settings { display:grid; gap:12px; margin-top:18px; min-width:0; }
.detection-count-row { display:grid; grid-template-columns:100px repeat(2,minmax(0,1fr)); align-items:center; gap:12px; padding:12px; border-radius:var(--radius-md); background:var(--surface-fill); }
.detection-count-row>strong { color:var(--label); font-size:13px; }
.detection-count-row .field { min-width:0; }
@media(max-width:600px) {
  .detection-count-row { grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
  .detection-count-row>strong { grid-column:1/-1; }
}
</style>
