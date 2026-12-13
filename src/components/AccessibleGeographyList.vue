<template>
  <div ref="root" class="a11y-geo-list" :class="{ 'a11y-geo-list--right': side === 'right' }">
    <label :id="labelId" class="a11y-geo-list__label">Browse geographies ({{ side }} map)</label>
    <v-autocomplete
      :model-value="selectedGeoid"
      :items="items"
      item-title="title"
      item-value="geoid"
      density="compact"
      variant="outlined"
      hide-details
      clearable
      placeholder="Search by name"
      :aria-labelledby="labelId"
      @update:model-value="onSelect"
    />
  </div>
</template>

<script lang="ts" setup>
import { computed, ref, watch, inject, nextTick, onMounted, onUnmounted } from 'vue'
import { useIndicatorLevelStore } from '../stores/indicatorLevelStore'
import type { Emitter } from 'mitt'

const props = defineProps<{
  side: 'left' | 'right'
}>()

const emitter = inject('mitt') as Emitter<Record<string, unknown>>
const indicatorStore = useIndicatorLevelStore(props.side)
const selectedGeoid = ref<string | number | null>(null)
const labelId = `a11y-geo-label-${props.side}`

const items = computed(() => {
  const indicator = indicatorStore.getCurrentIndicator()
  const rows = indicator?.google_sheets_data?.data
  if (!rows) return []

  return rows
    .filter((row: Record<string, unknown>) => {
      const geoid = String(row.geoid ?? '').toLowerCase()
      const name = String(row.name ?? '').toLowerCase()
      const filtered = indicator?.timeline?.filterOut?.some((f: string) =>
        geoid.includes(f.toLowerCase()),
      )
      return !filtered && !name.includes('school district')
    })
    .map((row: Record<string, unknown>) => ({
      geoid: row.geoid,
      title: String(row.name ?? row.geoid ?? ''),
      properties: row,
    }))
    .sort((a: { title: string }, b: { title: string }) => {
      const aNum = a.title.trim() !== '' && !isNaN(Number(a.title))
      const bNum = b.title.trim() !== '' && !isNaN(Number(b.title))
      if (aNum !== bNum) return aNum ? 1 : -1
      return aNum ? Number(a.title) - Number(b.title) : a.title.localeCompare(b.title)
    })
})

watch(
  () => indicatorStore.getCurrentIndicator()?.short_name,
  () => {
    selectedGeoid.value = null
  },
)

/*
 * Keep the box clear of the map legend. Tall legends (e.g. the school indicators' circle
 * legend) reach down past the box's usual spot, so when the two would overlap the box moves
 * to just below the legend.
 */
const root = ref<HTMLElement | null>(null)
let resizeObserver: ResizeObserver | null = null
let observedLegend: HTMLElement | null = null

function findLegend(): HTMLElement | null {
  return root.value?.parentElement?.querySelector<HTMLElement>(`.color-legend.${props.side} .legend-container`) ?? null
}

function placeBelowLegend() {
  const el = root.value
  if (!el) return
  el.style.top = ''
  const legend = findLegend()
  const parent = el.offsetParent as HTMLElement | null
  if (!legend || !parent || el.offsetHeight === 0) return
  const lb = legend.getBoundingClientRect()
  const eb = el.getBoundingClientRect()
  const pb = parent.getBoundingClientRect()
  const overlapsX = lb.left < eb.right && lb.right > eb.left
  const legendBottom = lb.bottom - pb.top + 8
  if (overlapsX && legendBottom > el.offsetTop) el.style.top = `${legendBottom}px`
}

function observeLegend() {
  if (!resizeObserver) return
  const legend = findLegend()
  if (legend === observedLegend) return
  if (observedLegend) resizeObserver.unobserve(observedLegend)
  observedLegend = legend
  if (legend) resizeObserver.observe(legend)
}

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => placeBelowLegend())
    if (root.value) resizeObserver.observe(root.value)
  }
  window.addEventListener('resize', placeBelowLegend)
  nextTick(() => { observeLegend(); placeBelowLegend() })
})

onUnmounted(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
  window.removeEventListener('resize', placeBelowLegend)
})

// The legend component is swapped when the indicator changes (area vs. point legend).
watch(
  () => indicatorStore.getCurrentIndicator()?.short_name,
  () => nextTick(() => { observeLegend(); placeBelowLegend() }),
)

function onSelect(geoid: string | number | null) {
  selectedGeoid.value = geoid
  if (geoid == null) {
    emitter.emit(`popup-${props.side}-clear`)
    return
  }
  const row = items.value.find((item: { geoid: unknown }) => String(item.geoid) === String(geoid))
  if (!row) return
  emitter.emit('a11y-select-feature', {
    side: props.side,
    properties: row.properties,
  })
}
</script>

<style scoped>
.a11y-geo-list {
  position: absolute;
  top: calc(var(--map-chrome-height, 5.5rem) + 4rem);
  left: 8px;
  z-index: 11;
  width: min(240px, 42vw);
  background: rgba(255, 255, 255, 0.96);
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  padding: 6px 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
}

.a11y-geo-list__label {
  display: block;
  font-size: 0.72rem;
  font-weight: 700;
  margin-bottom: 4px;
  color: #1e293b;
}

.a11y-geo-list--right {
  left: auto;
  right: 8px;
}
</style>
