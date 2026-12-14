<template>
  <div
    ref="root"
    class="a11y-geo-list"
    :class="{ 'a11y-geo-list--right': side === 'right', 'a11y-geo-list--open': open }"
    @keydown.esc="closePanel"
  >
    <!-- Collapsed: a small button, so the box doesn't sit over the map all the time. -->
    <button
      v-if="!open"
      ref="toggleBtn"
      type="button"
      class="a11y-geo-list__toggle"
      :aria-expanded="false"
      :aria-controls="panelId"
      :aria-label="`Browse geographies on the ${side} map${selectedTitle ? `, ${selectedTitle} selected` : ''}`"
      @click="openPanel"
    >
      <v-icon icon="mdi-format-list-bulleted" size="16" aria-hidden="true" />
      <span class="a11y-geo-list__toggle-text">{{ selectedTitle || 'Browse' }}</span>
    </button>

    <div v-else :id="panelId" class="a11y-geo-list__panel">
      <div class="a11y-geo-list__head">
        <label :id="labelId" class="a11y-geo-list__label">Browse geographies ({{ side }} map)</label>
        <button type="button" class="a11y-geo-list__close" aria-label="Close browse geographies" @click="closePanel">
          <v-icon icon="mdi-close" size="16" aria-hidden="true" />
        </button>
      </div>
      <v-autocomplete
        ref="autocomplete"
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
const panelId = `a11y-geo-panel-${props.side}`
const open = ref(false)
const toggleBtn = ref<HTMLButtonElement | null>(null)
const autocomplete = ref<{ focus?: () => void } | null>(null)

function openPanel() {
  open.value = true
  nextTick(() => {
    autocomplete.value?.focus?.()
    placeBelowLegend()
  })
}

/** Close and put keyboard focus back on the button that opened it. */
function closePanel() {
  if (!open.value) return
  open.value = false
  nextTick(() => {
    toggleBtn.value?.focus()
    placeBelowLegend()
  })
}

const selectedTitle = computed(() => {
  if (selectedGeoid.value == null) return ''
  const row = items.value.find((item: { geoid: unknown }) => String(item.geoid) === String(selectedGeoid.value))
  return row?.title ?? ''
})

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
  closePanel()
}
</script>

<style scoped>
.a11y-geo-list {
  position: absolute;
  top: calc(var(--map-chrome-height, 5.5rem) + 4rem);
  left: 8px;
  z-index: 11;
  max-width: min(240px, 42vw);
  background: rgba(255, 255, 255, 0.96);
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
}

.a11y-geo-list--open {
  width: min(240px, 42vw);
  padding: 6px 8px;
}

.a11y-geo-list__toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 5px 10px;
  font-size: 0.78rem;
  font-weight: 600;
  color: #1e293b;
  background: transparent;
  border: 0;
  border-radius: 8px;
  cursor: pointer;
}

.a11y-geo-list__toggle:hover {
  background: rgba(0, 0, 0, 0.04);
}

.a11y-geo-list__toggle:focus-visible,
.a11y-geo-list__close:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}

.a11y-geo-list__toggle-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.a11y-geo-list__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  margin-bottom: 4px;
}

.a11y-geo-list__close {
  display: inline-flex;
  padding: 2px;
  border: 0;
  background: transparent;
  border-radius: 4px;
  cursor: pointer;
  color: #475569;
}

.a11y-geo-list__label {
  display: block;
  font-size: 0.72rem;
  font-weight: 700;
  color: #1e293b;
}

.a11y-geo-list--right {
  left: auto;
  right: 8px;
}
</style>
