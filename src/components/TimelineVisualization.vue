<template>
  <div class="timeline-visualization-container" :class="side === 'left' ? 'left' : 'right'">
    <div class="timeline-header">
      <IndicatorSelector :side="side" @indicator-changed="handleIndicatorChange" />
    </div>
    <v-select v-if="availableYears.length > 0" v-model="selectedYear" :items="yearItems" label="Year"
      density="compact" variant="solo" elevation="0" hide-details class="year-selector"
      @update:model-value="handleYearChange"></v-select>
    <div ref="container" class="timeline-visualization">

      <div class="chart-label">
        <div class="chart-toolbar">
          <span class="chart-heading">Trend over time</span>
          <v-btn text="Download CSV" color="primary" append-icon="mdi-file-export" size="x-small"
            variant="tonal" @click="downloadCsvData"></v-btn>
        </div>
      </div>
      <div ref="chartPlot" class="chart-plot">
        <svg
          ref="svg"
          class="timeline-chart"
          role="img"
          :aria-label="chartAriaLabel"
          tabindex="0"
        ></svg>
        <div
          v-if="tooltip"
          class="timeline-tooltip"
          :class="{ flip: tooltip.flip }"
          :style="{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }"
          aria-hidden="true"
        >
          <div class="timeline-tooltip-title">{{ tooltip.title }}</div>
          <div v-for="(row, i) in tooltip.rows" :key="i" class="timeline-tooltip-row">
            <span class="timeline-tooltip-swatch" :style="{ background: row.color }"></span>
            <span class="timeline-tooltip-name">{{ row.name }}:</span>
            <strong>{{ row.value }}</strong>
          </div>
        </div>
        <table v-if="chartTableRows.length" class="sr-only timeline-data-table">
          <caption>Timeline values by year</caption>
          <thead>
            <tr>
              <th scope="col">Year</th>
              <th v-for="(col, i) in chartTableColumns" :key="i" scope="col">{{ col }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in chartTableRows" :key="row.year">
              <td>{{ row.yearLabel }}</td>
              <td v-for="(value, i) in row.values" :key="i">{{ value }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import * as d3 from 'd3'
import { ref, onMounted, onUnmounted, watch, nextTick, inject, computed, type ComputedRef } from 'vue'
import useIndicatorLevelStore from '../stores/indicatorLevelStore';
import IndicatorSelector from './IndicatorSelector.vue';
import { DEFAULT_GEO_SELECTION } from '../constants';
import { downloadGoogleSheetCsv } from '../utils/csvDownload';
import { resolveGoogleSheetsUrl } from '../utils/resolveGoogleSheetsUrl';
import { formatYearLabel } from '../utils/yearLabels';
import { useAccessibilityStore } from '../stores/accessibilityStore';

const emitter = inject('mitt') as any
const sitePath = inject<string>('sitePath', '')
interface Props {
  side: 'left' | 'right'
}

const props = defineProps<Props>()
const indicatorStore = useIndicatorLevelStore(props.side)
const accessibilityStore = useAccessibilityStore()

function transitionMs() {
  return accessibilityStore.enhancedVisual ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 0
    : 200
}

defineEmits<{
  indicatorChanged: [indicator: any, side: 'left' | 'right']
  close: []
}>()

const selectedColor = '#2563eb';
const hoveredColor = '#f59e0b';
const pinnedColor = '#ea580c';
const statewideColor = '#7d7d7d';
const currentYearColor = '#dc2626';

const DEFAULT_SELECTED_NAME = 'Chester & Lancaster'
const COUNTY_NAMES: Record<string, string> = {
  '45023': 'Chester Co.',
  '45057': 'Lancaster Co.',
}

/** Decimal places shown in the end-of-line labels and the hover tooltip. */
const LABEL_DECIMALS = 1
/** End-of-line labels: font size, minimum vertical spacing, and gap after the last point. */
const END_LABEL_FONT_PX = 11
const END_LABEL_LINE_PX = 13
const END_LABEL_GAP = 8
/**
 * End labels never take more than this share of the chart width. A label that is wider
 * goes on two lines (name, then value); a name still too wide is shortened with "…".
 */
const END_LABEL_MAX_SHARE = 0.22
const END_LABEL_MIN_WIDTH = 140
const DEFAULT_MARGIN_RIGHT = 6
/** A zoomed-in y-axis always spans at least this share of the highest value shown. */
const Y_MIN_SPAN_SHARE = 0.5

type ChartPoint = { year: number; value: number | null }
type ValidPoint = { year: number; value: number }
type SeriesKey = 'selected' | 'statewide' | 'pinned' | 'hovered'
interface ChartSeries {
  key: SeriesKey
  name: string
  /** Line and point color. */
  color: string
  /** Darker shade for text so labels stay readable on white. */
  textColor: string
  strokeWidth: number
  /** SVG dash pattern; set for the temporary hover line. */
  dash?: string
  valid: ValidPoint[]
}

/** Class names kept from the earlier chart so the existing CSS still applies. */
const SERIES_CLASSES: Record<SeriesKey, { line: string; point: string }> = {
  selected: { line: 'timeline-line', point: 'data-point' },
  statewide: { line: 'statewide-timeline-feature-line', point: 'statewide-data-feature-point' },
  pinned: { line: 'pinned-timeline-line', point: 'pinned-data-point' },
  hovered: { line: 'timeline-feature-line', point: 'data-feature-point' },
}

const chartTableColumns = ref<string[]>([])
const chartTableRows = ref<Array<{ year: number; yearLabel: string; values: string[] }>>([])
const chartAriaLabel = ref('Indicator timeline chart')

type TooltipRow = { name: string; color: string; value: string }
const tooltip = ref<{ title: string; rows: TooltipRow[]; x: number; y: number; flip: boolean } | null>(null)

function formatChartValue(value: number | null | undefined) {
  if (value == null || Number.isNaN(+value)) return 'No data'
  return value.toLocaleString()
}

/** Value as shown to readers, using the indicator's short format (e.g. "{{value}}%"). */
function formatDisplayValue(value: number | null | undefined) {
  if (value == null || Number.isNaN(+value)) return 'No data'
  const n = Number(value).toLocaleString(undefined, { maximumFractionDigits: LABEL_DECIMALS })
  const fmt = timelineValueFormat.value
  return fmt ? fmt.replace('{{value}}', n) : n
}

const container = ref<HTMLElement | null>(null)
const chartPlot = ref<HTMLElement | null>(null)
const svg = ref<SVGElement>()

let svgElement: d3.Selection<SVGElement, unknown, null, undefined>
let width = document.body.clientWidth * 0.33
let height = 130
/** margin.right is recomputed on every draw to fit the end-of-line labels. */
const margin = { top: 12, right: DEFAULT_MARGIN_RIGHT, bottom: 24, left: 28 }
/** Extra space between y-axis labels and the first/only year tick. */
const PLOT_PAD = 16
let yScale: d3.ScaleLinear<number, number> = d3.scaleLinear().domain([0, 100]).range([height - margin.bottom, margin.top])

/** Size the SVG to the plot area so axes and labels stay inside the card. */
function updateChartDimensions() {
  const plotEl = chartPlot.value
  if (plotEl) {
    const w = plotEl.clientWidth
    const h = plotEl.clientHeight
    if (w > 0) width = w
    if (h > 0) height = h
  } else if (container.value) {
    const w = container.value.clientWidth
    if (w > 0) width = w
  } else {
    width = document.body.clientWidth * 0.33
  }
  yScale.range([height - margin.bottom, margin.top])
}

function yearLabel(year: number) {
  return formatYearLabel(indicatorStore.getCurrentIndicator(), year)
}

/** Nudge edge tick labels inward when a long label (e.g. "2010-2020") would be clipped. */
function keepXTickLabelsInView(
  axisGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
  xScale: d3.ScaleLinear<number, number>,
) {
  const inset = 2
  axisGroup.selectAll<SVGTextElement, number>('.tick text').each(function (d) {
    const half = this.getComputedTextLength() / 2
    const x = xScale(d)
    const overflowRight = x + half - (width - inset)
    const overflowLeft = inset - (x - half)
    if (overflowRight > 0) d3.select(this).attr('dx', -overflowRight)
    else if (overflowLeft > 0) d3.select(this).attr('dx', overflowLeft)
  })
}

// Year selector - get available years from the indicator data
const availableYears = computed(() => {
  const indicator = indicatorStore.getCurrentIndicator()
  const raw_data = indicator?.google_sheets_data

  if (!raw_data) return []

  const headerShortNames = raw_data.headerShortNames
  return Array.from(
    new Set(
      headerShortNames
      .map(
        (year: string) => Number(
          year.replace(indicator?.timeline?.yearValuePrefix || '', '')
        )
      )
      .filter((year: number) => year !== null && year !== undefined && !isNaN(year))
      .sort((a: number, b: number) => a - b)
    )
  )
})

const yearItems = computed(() =>
  (availableYears.value as number[]).map((year) => ({ title: yearLabel(year), value: year }))
)

const timelineValueFormat = computed(() => {
  const indicator = indicatorStore.getCurrentIndicator()
  return indicator?.timeline?.yearValueShortFormat as string | null || null
}) as ComputedRef<string | null>

const selectedYear = computed({
  get: () => indicatorStore.getCurrentYear(),
  set: (value: number | null) => {
    if (value !== null) {
      indicatorStore.setCurrentYear(value)
    }
  }
})

const handleYearChange = (year: number) => {
  indicatorStore.setCurrentYear(year)
}

const processData = (_feature: string | number | null) => {

  const indicator = indicatorStore.getCurrentIndicator()

  const raw_data = indicator?.google_sheets_data

  if (!raw_data) return []
  const rows = raw_data.data

  const currentGeoSelection = _feature || indicatorStore.getCurrentGeoSelection()

  let matchingRow: Record<string, any> | undefined = undefined;
  const data: ChartPoint[] = []

  matchingRow = rows.find((_row: Record<string, any>) =>
    '' + _row.geoid === '' + currentGeoSelection
  )

  if (!matchingRow) return []
    ; (availableYears.value as number[]).forEach((year: number) => {
      let yearKey =
        indicator?.timeline?.yearValuePrefix
          ? `${indicator.timeline.yearValuePrefix}${year}`
          : year.toString()
      let yearValue = matchingRow?.[yearKey]
      data.push({
        year: year,
        value: yearValue != null && yearValue !== "" ? Number(yearValue) : null
      })
    })

  return data
}

const downloadCsvData = async () => {
  const indicator = indicatorStore.getCurrentIndicator()
  const url = resolveGoogleSheetsUrl(indicator ?? undefined, sitePath)
  if (!url) return

  try {
    await downloadGoogleSheetCsv(url, {
      fallbackFilename: `${indicator?.short_name ?? 'data'}.csv`,
    })
  } catch (error) {
    console.error('Failed to download CSV from Google Sheet', error)
  }
}

const hoveredGeoName = ref('');
/** Geoid of the map feature under the pointer, drawn as the orange line. */
let lastHoveredFeatureId: string | null = null

const showStatewide = computed(() => {
  return indicatorStore?.getCurrentIndicator()?.google_sheets_data?.data?.find((feature: any) => feature?.geoid?.toLowerCase() === 'statewide') !== undefined && !indicatorStore?.getCurrentIndicator()?.timeline?.filterOut?.some((filter: string) => filter.toLowerCase() === 'statewide')
}) as ComputedRef<boolean>

/**
 * Display name for a geography: the sheet's `name` column when it has one (schools,
 * facilities), the county name, "Chester & Lancaster" for the overall row, else the geoid.
 * Read from the data itself so the label always matches the line that is drawn.
 */
function geoDisplayName(geoid: string | null | undefined): string {
  const id = String(geoid ?? '').trim()
  if (!id || id.toLowerCase() === 'overall') return DEFAULT_SELECTED_NAME
  if (id.toLowerCase() === 'statewide') return 'Statewide'
  if (COUNTY_NAMES[id]) return COUNTY_NAMES[id]
  const rows = indicatorStore.getCurrentIndicator()?.google_sheets_data?.data ?? []
  const row = rows.find((r: Record<string, any>) => String(r.geoid) === id)
  const name = row?.name != null ? String(row.name).trim() : ''
  return name || id
}

function toValid(data: ChartPoint[]): ValidPoint[] {
  return data
    .filter((d) => d.value !== null && !isNaN(+d.value))
    .map((d) => ({ year: d.year, value: Number(Number(d.value).toFixed(2)) }))
}

/**
 * The lines to draw, in drawing order:
 * - Chester & Lancaster and Statewide are always there, as reference lines.
 * - A geography clicked on the map is pinned: a solid dark-orange line that stays until
 *   the selection is cleared (closing its popup).
 * - A geography under the pointer adds a temporary dashed line, unless it is the pinned
 *   one (no duplicate line).
 */
function buildSeries(overallData: ChartPoint[]): ChartSeries[] {
  const list: ChartSeries[] = [{
    key: 'selected',
    name: DEFAULT_SELECTED_NAME,
    color: selectedColor,
    textColor: '#1d4ed8',
    strokeWidth: 2,
    valid: toValid(overallData),
  }]
  if (showStatewide.value) {
    list.push({
      key: 'statewide',
      name: 'Statewide',
      color: statewideColor,
      textColor: '#4b5563',
      strokeWidth: 1,
      valid: toValid(processData('statewide')),
    })
  }
  const pinnedId = pinnedGeoid()
  if (pinnedId) {
    list.push({
      key: 'pinned',
      name: geoDisplayName(pinnedId),
      color: pinnedColor,
      textColor: '#9a3412',
      strokeWidth: 2,
      valid: toValid(processData(pinnedId)),
    })
  }
  const hoveredId = lastHoveredFeatureId
  if (hoveredId && hoveredId !== pinnedId && !isReferenceGeoid(hoveredId)) {
    list.push({
      key: 'hovered',
      name: hoveredGeoName.value || geoDisplayName(hoveredId),
      color: hoveredColor,
      textColor: '#b45309',
      strokeWidth: 1.5,
      dash: '4,3',
      valid: toValid(processData(hoveredId)),
    })
  }
  return list
}

/**
 * The summary rows ("overall" = Chester & Lancaster, "statewide") are always drawn as
 * reference lines, so choosing them (on the map or in Browse geographies) adds no line.
 */
function isReferenceGeoid(id: string | null | undefined): boolean {
  const v = String(id ?? '').trim().toLowerCase()
  return v === DEFAULT_GEO_SELECTION || v === 'statewide'
}

/** Geography clicked on the map or chosen in Browse, or null when nothing is pinned. */
function pinnedGeoid(): string | null {
  const id = String(indicatorStore.getCurrentGeoSelection() ?? '').trim()
  return id && !isReferenceGeoid(id) ? id : null
}

/** Screen-reader table: one row per year, one column per line on the chart. */
function updateChartTable(data: ChartPoint[], series: ChartSeries[]) {
  chartTableColumns.value = series.map((s) => s.name)
  chartTableRows.value = data
    .map((d) => d.year)
    .filter((year) => series.some((s) => s.valid.some((p) => p.year === year)))
    .map((year) => ({
      year,
      yearLabel: yearLabel(year),
      values: series.map((s) => formatDisplayValue(s.valid.find((p) => p.year === year)?.value)),
    }))
}

/**
 * Spread labels apart so none overlap, keeping them inside [top, bottom].
 * Each label is anchored at its first line's y; `heights` is the space it takes (one or two lines).
 */
function dodgeLabels(ys: number[], heights: number[], top: number, bottom: number) {
  const order = ys.map((y, i) => ({ y, h: heights[i], i })).sort((a, b) => a.y - b.y)
  for (let k = 1; k < order.length; k++) {
    order[k].y = Math.max(order[k].y, order[k - 1].y + order[k - 1].h)
  }
  const last = order[order.length - 1]
  if (last) last.y = Math.min(last.y, bottom - (last.h - END_LABEL_LINE_PX))
  for (let k = order.length - 2; k >= 0; k--) {
    order[k].y = Math.min(order[k].y, order[k + 1].y - order[k].h)
  }
  if (order.length && order[0].y < top) {
    const shift = top - order[0].y
    order.forEach((o) => { o.y += shift })
  }
  const out = [...ys]
  order.forEach((o) => { out[o.i] = o.y })
  return out
}

/**
 * Hide x-axis year labels that would collide (e.g. 2020 and 2023 on a narrow chart).
 * The last year always stays; earlier labels are dropped when they would overlap the next kept one.
 */
function hideOverlappingXTickLabels(axisGroup: d3.Selection<SVGGElement, unknown, null, undefined>) {
  const nodes = axisGroup.selectAll<SVGTextElement, number>('.tick text').nodes()
  let nextLeft = Infinity
  for (let k = nodes.length - 1; k >= 0; k--) {
    const box = nodes[k].getBoundingClientRect()
    if (box.right + 4 > nextLeft) {
      d3.select(nodes[k]).style('opacity', 0)
    } else {
      d3.select(nodes[k]).style('opacity', null)
      nextLeft = box.left
    }
  }
}

const renderChart = () => {
  if (!svg.value) return

  updateChartDimensions()

  const overall = processData(DEFAULT_GEO_SELECTION)
  const data = overall.length ? overall : processData(null)

  if (data.length === 0) return

  tooltip.value = null
  d3.select(svg.value).selectAll('*').remove()
  svgElement = d3.select(svg.value)
    .attr('width', width)
    .attr('height', height)

  const allSeries = buildSeries(data)
  const selected = allSeries[0]
  if (selected.valid.length === 0) {
    margin.right = DEFAULT_MARGIN_RIGHT
    chartTableColumns.value = []
    chartTableRows.value = []
    chartAriaLabel.value = 'Timeline chart has no data for the selected geography'
    // Just show x-axis with years
    createAxisOnly(data)
    return
  }
  const series = allSeries.filter((s) => s.valid.length > 0)

  // Only one year of data: a trend line would be a lone dot, so show the values instead.
  const yearsWithData = new Set(series.flatMap((s) => s.valid.map((p) => p.year)))
  if (yearsWithData.size === 1) {
    renderSingleYear(series, [...yearsWithData][0], data)
    return
  }

  updateChartTable(data, series)
  const indicator = indicatorStore.getCurrentIndicator() as { short_title?: string; title?: string } | null
  const indicatorTitle = indicator?.short_title ?? indicator?.title ?? 'Indicator'
  chartAriaLabel.value = `${indicatorTitle} timeline, years ${yearLabel(selected.valid[0].year)} to ${yearLabel(selected.valid[selected.valid.length - 1].year)}`

  // End-of-line labels: draw them first so they can be measured, then reserve room on the right.
  const labelGroup = svgElement.append('g')
    .attr('class', 'end-labels')
    .style('pointer-events', 'none')
  const maxLabelWidth = Math.max(END_LABEL_MIN_WIDTH, width * END_LABEL_MAX_SHARE)
  const labels = series.map((s) => {
    const last = s.valid[s.valid.length - 1]
    const text = labelGroup.append('text')
      .attr('class', `end-label end-label-${s.key}`)
      .attr('dominant-baseline', 'middle')
      .style('font-size', `${END_LABEL_FONT_PX}px`)
    const nameSpan = text.append('tspan')
      .style('fill', s.textColor)
      .style('font-weight', '600')
      .text(s.name)
    const valueSpan = text.append('tspan')
      .attr('dx', 4)
      .style('fill', s.textColor)
      .style('font-weight', '700')
      .text(formatDisplayValue(last.value))
    const node = text.node() as SVGTextElement
    // Too wide for one line: put the value on a second line under the name.
    const wrapped = node.getBBox().width > maxLabelWidth
    if (wrapped) {
      nameSpan.attr('x', 0)
      valueSpan.attr('x', 0).attr('dx', 0).attr('dy', END_LABEL_LINE_PX)
    }
    // Shorten long names (e.g. long tract names) so the label column stays reasonable.
    let name = s.name
    while (node.getBBox().width > maxLabelWidth && name.length > 1) {
      name = name.slice(0, -1)
      nameSpan.text(`${name.trimEnd()}…`)
    }
    // getBBox includes the gap between name and value, which getComputedTextLength leaves out.
    return {
      series: s,
      last,
      text,
      valueSpan,
      wrapped,
      height: wrapped ? END_LABEL_LINE_PX * 2 : END_LABEL_LINE_PX,
      width: node.getBBox().width,
    }
  })
  const labelWidth = Math.max(0, ...labels.map((l) => l.width))
  margin.right = Math.max(DEFAULT_MARGIN_RIGHT, labelWidth + END_LABEL_GAP + 6 - PLOT_PAD)

  // Calculate scales
  const xScale = createXScale(data)
  yScale = createYScale(series.flatMap((s) => s.valid.map((p) => p.value)))
  const plotRight = width - margin.right - PLOT_PAD
  const gridRight = plotRight + 4
  const xAxisY = height - margin.bottom

  // Create axes
  const yearTicks = data.map((d) => d.year).filter((y) => !isNaN(y)).sort((a, b) => a - b)
  const xAxis = d3.axisBottom(xScale)
    .tickValues(yearTicks)
    .tickFormat((d) => yearLabel(d as number))
    .tickSize(4)
    .tickPadding(6)

  const yAxis = d3.axisLeft(yScale)
    .tickFormat((d) => {
      return d.toLocaleString().replace(',000', 'K');
    })
    .tickSize(-(gridRight - margin.left))
    .tickPadding(2)
    .ticks(5)

  // Add axes
  const xAxisGroup = svgElement.append('g')
    .attr('class', 'x-axis')
    .attr('transform', `translate(0, ${xAxisY})`)
    .call(xAxis)
  xAxisGroup.selectAll('text')
    .style('font-size', '10px')
    .style('fill', '#666')
  keepXTickLabelsInView(xAxisGroup, xScale)
  hideOverlappingXTickLabels(xAxisGroup)

  svgElement.append('g')
    .attr('class', 'y-axis')
    .attr('transform', `translate(${margin.left}, 0)`)
    .call(yAxis)
    .selectAll('text')
    .style('font-size', '10px')
    .style('fill', '#666')

  // Style grid lines
  svgElement.selectAll('.y-axis .tick line')
    .style('stroke', '#e0e0e0')
    .style('stroke-width', 1)

  // Add vertical line for current year
  const currentYear = indicatorStore.getCurrentYear()
  if (currentYear && data.some(d => d.year === currentYear)) {
    const currentYearX = xScale(currentYear)
    svgElement.append('line')
      .attr('class', 'current-year-line')
      .attr('x1', currentYearX)
      .attr('x2', currentYearX)
      .attr('y1', margin.top)
      .attr('y2', xAxisY)
      .style('stroke', currentYearColor)
      .style('stroke-width', 1.5)
      .style('stroke-dasharray', '3,3')
      .style('opacity', 0.7)
  }

  const line = d3.line<ValidPoint>()
    .x(d => xScale(d.year))
    .y(d => yScale(d.value))
    .curve(d3.curveMonotoneX)

  const baseRadius = (d: ValidPoint) => (d.year === currentYear ? 5 : 4)

  series.forEach((s) => {
    const cls = SERIES_CLASSES[s.key]
    svgElement.append('path')
      .datum(s.valid)
      .attr('class', cls.line)
      .attr('d', line)
      .style('fill', 'none')
      .style('stroke', s.color)
      .style('stroke-width', s.strokeWidth)
      .style('stroke-dasharray', s.dash ?? 'none')

    const circles = svgElement.selectAll<SVGCircleElement, ValidPoint>(`circle.${cls.point}`)
      .data(s.valid)
      .enter()
      .append('circle')
      .attr('class', `${cls.point} chart-point`)
      .attr('cx', d => xScale(d.year))
      .attr('cy', d => yScale(d.value))
      .attr('r', baseRadius)
      // Points keep their line's color; the selected year is marked by the dashed red line
      // and a slightly larger point.
      .style('fill', s.color)
      .style('stroke', '#fff')
      .style('stroke-width', s.key === 'selected' ? 2 : 1)

    if (s.key === 'selected') {
      // Keyboard access: points can be focused (shows the tooltip) and activated (selects the year).
      circles
        .attr('tabindex', 0)
        .attr('role', 'button')
        .attr('aria-label', (d) => `Select year ${yearLabel(d.year)}, value ${formatChartValue(d.value)}`)
        .on('keydown', function (event: KeyboardEvent, d) {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            indicatorStore.setCurrentYear(d.year)
          }
        })
        .on('focus', (_, d) => showHover(d.year))
        .on('blur', () => hideHover())
    }
  })

  // Position the end labels beside the last point of each line, spread apart so they don't collide.
  const labelX = plotRight + END_LABEL_GAP
  const ys = dodgeLabels(
    labels.map((l) => yScale(l.last.value)),
    labels.map((l) => l.height),
    margin.top,
    xAxisY - END_LABEL_LINE_PX / 2,
  )
  labels.forEach((l, i) => {
    l.text.attr('x', labelX).attr('y', ys[i])
    l.text.selectAll('tspan').filter((_, j) => j === 0).attr('x', labelX)
    if (l.wrapped) l.valueSpan.attr('x', labelX)
  })
  labelGroup.raise()

  // Hover: a vertical guide plus a tooltip listing every line's value for the nearest year.
  const guide = svgElement.append('line')
    .attr('class', 'hover-guide')
    .attr('y1', margin.top)
    .attr('y2', xAxisY)
    .style('stroke', '#94a3b8')
    .style('stroke-width', 1)
    .style('pointer-events', 'none')
    .style('display', 'none')

  const nearestYear = (mx: number) =>
    d3.least(yearTicks, (y) => Math.abs(xScale(y) - mx)) ?? yearTicks[0]

  function showHover(year: number) {
    const x = xScale(year)
    guide.style('display', null).attr('x1', x).attr('x2', x)
    svgElement.selectAll<SVGCircleElement, ValidPoint>('circle.chart-point')
      .transition().duration(transitionMs())
      .attr('r', (d) => (d.year === year ? 6 : baseRadius(d)))
    const rows = series
      .map((s) => {
        const p = s.valid.find((v) => v.year === year)
        return {
          name: s.name,
          color: s.color,
          value: formatDisplayValue(p?.value),
          sortValue: p ? p.value : -Infinity,
        }
      })
      .sort((a, b) => b.sortValue - a.sortValue)
      .map(({ name, color, value }) => ({ name, color, value }))
    tooltip.value = {
      title: yearLabel(year),
      rows,
      x,
      y: margin.top,
      flip: x > width * 0.55,
    }
  }

  function hideHover() {
    guide.style('display', 'none')
    svgElement.selectAll<SVGCircleElement, ValidPoint>('circle.chart-point')
      .transition().duration(transitionMs())
      .attr('r', baseRadius)
    tooltip.value = null
  }

  // Transparent layer over the plot that tracks the pointer. Clicking still selects the nearest year.
  svgElement.append('rect')
    .attr('class', 'hover-overlay')
    .attr('x', margin.left)
    .attr('y', 0)
    .attr('width', Math.max(0, gridRight - margin.left))
    .attr('height', xAxisY)
    .style('fill', 'transparent')
    .style('cursor', 'pointer')
    .on('mousemove', (event: MouseEvent) => {
      const [mx] = d3.pointer(event)
      showHover(nearestYear(mx))
    })
    .on('mouseleave', () => hideHover())
    .on('click', (event: MouseEvent) => {
      const [mx] = d3.pointer(event)
      indicatorStore.setCurrentYear(nearestYear(mx))
    })

  // Keep the keyboard-focusable points above the hover layer.
  svgElement.selectAll('circle.data-point').raise()
}

/** One year of data: a short note and each line's value, in place of a trend chart. */
function renderSingleYear(series: ChartSeries[], year: number, data: ChartPoint[]) {
  margin.right = DEFAULT_MARGIN_RIGHT
  updateChartTable(data, series)
  chartAriaLabel.value = `Only one year of data (${yearLabel(year)}); no trend to show yet`

  const left = margin.left
  const g = svgElement.append('g').attr('class', 'single-year')
  g.append('text')
    .attr('x', left)
    .attr('y', margin.top + 10)
    .style('font-size', '12px')
    .style('fill', '#6b7280')
    .text(`Only one year of data so far (${yearLabel(year)}), so there is no trend to show yet.`)

  const rowH = 22
  series
    .map((s) => ({ s, value: s.valid[0].value }))
    .sort((a, b) => b.value - a.value)
    .forEach(({ s, value }, i) => {
      const y = margin.top + 40 + i * rowH
      g.append('circle')
        .attr('cx', left + 5)
        .attr('cy', y - 4)
        .attr('r', 5)
        .style('fill', s.color)
      const t = g.append('text')
        .attr('x', left + 16)
        .attr('y', y)
        .style('font-size', '14px')
      t.append('tspan').style('fill', s.textColor).style('font-weight', '600').text(s.name)
      t.append('tspan').attr('dx', 6).style('fill', s.textColor).style('font-weight', '700').text(formatDisplayValue(value))
    })
}

/** Coalesce bursts of map hover events into one redraw per frame. */
let renderQueued = false
function scheduleRender() {
  if (renderQueued) return
  renderQueued = true
  requestAnimationFrame(() => {
    renderQueued = false
    renderChart()
  })
}

const createAxisOnly = (data: ChartPoint[]) => {
  const xScale = createXScale(data)
  const yearTicks = data.map((d) => d.year).filter((y) => !isNaN(y)).sort((a, b) => a - b)
  const xAxisY = height - margin.bottom

  const xAxis = d3.axisBottom(xScale)
    .tickValues(yearTicks)
    .tickFormat((d) => yearLabel(d as number))
    .tickSize(0)
    .tickPadding(6)

  const xAxisGroup = svgElement.append('g')
    .attr('class', 'x-axis')
    .attr('transform', `translate(0, ${xAxisY})`)
    .call(xAxis)
  xAxisGroup.selectAll('text')
    .style('font-size', '10px')
    .style('fill', '#666')
  keepXTickLabelsInView(xAxisGroup, xScale)
  hideOverlappingXTickLabels(xAxisGroup)

  // Add vertical line for current year
  const currentYear = indicatorStore.getCurrentYear()
  if (currentYear && data.some(d => d.year === currentYear)) {
    const currentYearX = xScale(currentYear)
    svgElement.append('line')
      .attr('class', 'current-year-line')
      .attr('x1', currentYearX)
      .attr('x2', currentYearX)
      .attr('y1', margin.top)
      .attr('y2', xAxisY)
      .style('stroke', currentYearColor)
      .style('stroke-width', 1.5)
      .style('stroke-dasharray', '3,3')
      .style('opacity', 0.7)
  }

  // Add "No data" text
  svgElement.append('text')
    .attr('x', width / 2)
    .attr('y', (margin.top + xAxisY) / 2)
    .attr('text-anchor', 'middle')
    .style('font-size', '12px')
    .style('fill', '#999')
    .text('No data available')
}

const createXScale = (data: ChartPoint[]) => {
  const years = data
    .map((d) => d.year)
    .filter((y) => y !== null && y !== undefined && !isNaN(Number(y)))
    .sort((a, b) => a - b)

  const plotLeft = margin.left + PLOT_PAD
  const plotRight = width - margin.right - PLOT_PAD

  if (years.length === 0) {
    return d3.scaleLinear().domain([0, 1]).range([plotLeft, plotRight])
  }

  if (years.length === 1) {
    const year = years[0]
    return d3.scaleLinear()
      .domain([year - 0.5, year + 0.5])
      .range([plotLeft, plotRight])
  }

  return d3.scaleLinear()
    .domain([years[0], years[years.length - 1]])
    .range([plotLeft, plotRight])
}
/**
 * Y-axis for the lines currently drawn (selected, statewide, hovered).
 * - Starts at 0 unless the values sit high above it (e.g. graduation rates around 80%).
 * - When it does zoom in, the axis still spans at least half of the top value, so small
 *   differences (14.0% vs 14.5%) are not stretched to fill the whole chart.
 * - Negative values (population change) get room below as well.
 */
const createYScale = (values: number[]) => {
  const range: [number, number] = [height - margin.bottom, margin.top]
  if (values.length === 0) return d3.scaleLinear().domain([0, 100]).range(range)

  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const pad = Math.max((hi - lo) * 0.15, Math.abs(hi) * 0.05) || 1
  const top = hi + pad
  let lower: number
  if (lo < 0) {
    lower = lo - pad
  } else {
    lower = Math.max(0, Math.min(lo - pad, top - Math.abs(hi) * Y_MIN_SPAN_SHARE))
    if (lower < Math.abs(hi) * 0.25) lower = 0
  }

  return d3.scaleLinear()
    .domain([lower, top])
    .nice(5)
    .range(range)
}

const handleIndicatorChange = async () => {
  // Indicator is already set by IndicatorSelector component
  nextTick(renderChart)
}

let chartResizeObserver: ResizeObserver | null = null

// Redraw when the indicator, year, or selected geography changes
watch([() => indicatorStore.getCurrentIndicator(), () => indicatorStore.getCurrentYear(), () => indicatorStore.getCurrentGeoSelection()],
  () => {
    nextTick(renderChart)
  },
  { deep: true }
)

const onResizeMaps = () => {
  nextTick(renderChart)
}
const onFeatureHovered = (feature: string | null) => {
  lastHoveredFeatureId = feature
  if (feature === null) hoveredGeoName.value = ''
  scheduleRender()
}
const onFeatureNameHovered = (feature: string | null) => {
  hoveredGeoName.value = feature || ''
  scheduleRender()
}

onMounted(() => {
  nextTick(renderChart)

  if (typeof ResizeObserver !== 'undefined' && container.value) {
    chartResizeObserver = new ResizeObserver(() => {
      nextTick(renderChart)
    })
    chartResizeObserver.observe(container.value)
  }
  emitter.on('resize-maps', onResizeMaps)
  emitter.on(`feature-${props.side}-hovered`, onFeatureHovered)
  emitter.on(`feature-name-${props.side}-hovered`, onFeatureNameHovered)
})

onUnmounted(() => {
  chartResizeObserver?.disconnect()
  chartResizeObserver = null
  emitter.off('resize-maps', onResizeMaps)
  emitter.off(`feature-${props.side}-hovered`, onFeatureHovered)
  emitter.off(`feature-name-${props.side}-hovered`, onFeatureNameHovered)
})
</script>

<style scoped>
.viz-legend {
  width: 100%;
  border-collapse: collapse;
  /* border: 1px solid #e5e7eb;
  border-radius: 5px;
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); */
}

.viz-legend td {
  padding: 4px;
  margin: 0;
  width: 33%;
  text-align: center;
}

.viz-legend span {
  font-size: smaller;
  font-weight: bold;
  color: #6b7280;
}

.viz-legend span.selected-color {
  display: inline-block;
  width: 20px;
  height: 0;
  margin-bottom: 2.5px;
  margin-left: 5px;
}

.viz-legend span.hovered-color {
  display: inline-block;
  width: 20px;
  height: 0;
  margin-bottom: 2.5px;
  margin-left: 5px;
}

.viz-legend span.selected-geo {
  display: inline-block;
  font-weight: bold;
  font-size: .9em;
}

.viz-legend span.hovered-geo {
  display: inline-block;
  font-weight: bold;
  font-size: .9em;
}

.timeline-visualization-container {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.timeline-visualization-container * {
  pointer-events: all;
}

.timeline-visualization-container.left {

}

.orientation-top-bottom .timeline-visualization-container.right {
  left: unset;
}



.timeline-visualization {
  position: absolute;
  right: 5px;
  left: 25%;
  top: auto;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.95);
  border: 1px solid #e5e7eb;
  border-radius: 5px;
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
  cursor: move;
  z-index: 1000;
  user-select: none;
  height: 200px;
  bottom: 5px;
}

.chart-plot {
  flex: 1 1 0;
  min-height: 0;
  position: relative;
  overflow: hidden;
}

.timeline-header {
  position: absolute;
  bottom: 3em;
  width: 24%;
  left: 5px;
  z-index: 1;
  display: flex;
  justify-content: space-between;
  align-items: center;
  /* max-width: 25%; */
}

.right .timeline-header {
  /* left: calc(50% + 5px); */
}

.left .timeline-header {
  /* left: 5px; */
}

.left .timeline-visualization {
    /* left: 50%;
    transform: translateX(-101%); */
}

.right .timeline-visualization {
  right: 5px;
}

.chart-label {
  flex: 0 0 auto;
  font-weight: 600;
  font-size: smaller;
  padding: 4px 8px 2px;
  text-align: left;
  line-height: 1.15;
  width: 100%;
  /* max-height: 3.2em; */
  margin-bottom: -.5rem;
  overflow: hidden;
}



.close-btn {
  background: none;
  border: none;
  font-size: 16px;
  color: #6b7280;
  cursor: pointer;
  padding: 0;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
}

.close-btn:hover {
  background: #f3f4f6;
  color: #374151;
}

.timeline-chart {
  display: block;
  width: 100%;
  height: 100%;
  position: absolute;
  left: 0;
  top: 0;
  overflow: visible;
}

:deep(.x-axis .tick text) {
  font-size: 10px;
  fill: #6b7280;
}

/* D3 styles */
:deep(.y-axis .tick text) {
  font-size: 10px;
  fill: #6b7280;
}

:deep(.y-axis .tick line) {
  stroke: #e5e7eb;
  stroke-width: 1;
}

:deep(.timeline-line) {
  fill: none;
  stroke: #2563eb;
  stroke-width: 2;
}

:deep(.statewide-timeline-feature-line),
:deep(.timeline-feature-line) {
  fill: none;
  stroke: #7d7d7d;
  stroke-width: 2;
}

:deep(.data-point) {
  fill: #2563eb;
  stroke: #fff;
  stroke-width: 2;
  cursor: pointer;
}

:deep(.statewide-data-feature-point) {
  fill: #7d7d7d;
  stroke: #fff;
  stroke-width: 2;
  cursor: pointer;
}

:deep(.data-feature-point) {
  fill: #7d7d7d;
  stroke: #fff;
  stroke-width: 2;
  cursor: pointer;
}

:deep(.data-point:hover) {
  fill: #1d4ed8;
}

:deep(.statewide-data-feature-point:hover) {
  fill: #7d7d7d;
}

:deep(.data-feature-point:hover) {
  fill: #d1d1d1;
}



/* .hovered-geo {
  display: inline-block;
  width: 20px;
  height: 20px;
  margin-bottom: 2.5px;
  margin-left: 5px;
} */

.hovered-color {
  display: inline-block;
  width: 20px;
  height: 0;
  margin-bottom: 2.5px;
  margin-left: 5px;
}

.year-selector {
  width: 24%;
  position: absolute;
  bottom: 5px;
  left: 5px;
}

.left .year-selector {
  /* left: 5px; */
}

.right .year-selector {
  /* left: calc(50% + 5px); */
}

.chart-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.chart-heading {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #5b7083;
}

.timeline-tooltip {
  position: absolute;
  z-index: 2;
  transform: translateX(12px);
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.12);
  padding: 6px 8px;
  font-size: 11px;
  line-height: 1.4;
  color: #374151;
  white-space: nowrap;
}

.timeline-tooltip.flip {
  transform: translateX(calc(-100% - 12px));
}

.timeline-visualization-container .timeline-tooltip,
.timeline-visualization-container .timeline-tooltip * {
  pointer-events: none;
}

.timeline-tooltip-title {
  font-weight: 700;
  font-size: 12px;
  color: #111827;
  margin-bottom: 2px;
}

.timeline-tooltip-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.timeline-tooltip-swatch {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: 0 0 auto;
}
</style>
<style>
.orientation-top-bottom .color-legend.right {
  top: calc(50% + 3rem);
}

.orientation-top-bottom .color-legend {
  left: 50%;
  right: auto;
  transform: translateX(-50%);
}

.orientation-top-bottom .legend-container {
  right: 0;
  left: unset;
  width: 100% !important;
}

.selected-color {
  display: inline-block;
  width: 20px;
  height: 0;
  margin-bottom: 2.5px;
  margin-left: 5px;
}

.selected-geo {
  display: inline-block;
  font-weight: bold;
  font-size: .9em;
}
</style>