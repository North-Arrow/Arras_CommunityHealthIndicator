<template>
  <div class="landing">
    <!-- Hero: title over a single community photo -->
    <section class="hero" :aria-label="heroSlides.length ? heroAlt : undefined">
      <div class="hero__slides" aria-hidden="true">
        <div
          v-for="(slide, i) in heroSlides"
          :key="slide.src"
          class="hero__slide"
          :class="{ 'hero__slide--active': i === heroIndex }"
          :style="{
            backgroundImage: heroLoaded.has(i) ? `url('${slideshowBase}${slide.src}')` : undefined,
            backgroundPosition: slide.position || 'center',
          }"
        />
      </div>
      <div class="hero__scrim">
        <div class="hero__inner">
          <h1 class="hero__title">{{ title }}</h1>
          <p v-if="subtitle" class="hero__subtitle">{{ subtitle }}</p>
        </div>
      </div>
      <button
        v-if="heroSlides.length > 1"
        type="button"
        class="hero__toggle"
        :aria-label="heroPlaying ? 'Pause photo slideshow' : 'Play photo slideshow'"
        :aria-pressed="!heroPlaying"
        @click="toggleHero"
      >
        <v-icon :icon="heroPlaying ? 'mdi-pause' : 'mdi-play'" size="18" aria-hidden="true" />
      </button>
    </section>

    <v-container class="landing__body">
      <!-- Intro text (Arras's wording, left-aligned for readability) -->
      <section class="intro" aria-label="About this dashboard">
        <p class="intro__text" v-html="mainConfig.landing_text"></p>
      </section>

      <!-- Indicator areas -->
      <section class="areas" aria-labelledby="areas-heading">
        <h2 id="areas-heading" class="section-heading">Explore indicator areas</h2>
        <ul class="areas__grid">
          <li v-for="cat in categories" :key="cat.title" class="areas__item">
            <a
              v-if="cat.enabled"
              :href="mapHref(cat.query_str)"
              class="area-card"
              :style="{ '--area-color': areaColor(cat) }"
              @click="onMapLinkClick($event, cat.query_str)"
            >
              <span class="area-card__icon-wrap" aria-hidden="true">
                <img :src="cat.icon" alt="" class="area-card__icon" />
              </span>
              <span class="area-card__title">{{ cat.title }}</span>
              <span v-if="indicatorCount(cat)" class="area-card__count">
                {{ indicatorCount(cat) }} indicators
              </span>
              <span v-if="exampleIndicators(cat).length" class="area-card__examples">
                <span
                  v-for="name in exampleIndicators(cat).slice(0, 3)"
                  :key="name"
                  class="area-card__example"
                >{{ name }}</span>
                <span v-if="exampleIndicators(cat).length > 3" class="area-card__more">
                  + {{ exampleIndicators(cat).length - 3 }} more
                </span>
              </span>
              <span class="area-card__cta" aria-hidden="true">
                Explore <v-icon icon="mdi-arrow-right" size="16" />
              </span>
            </a>
            <div v-else class="area-card area-card--disabled" aria-disabled="true">
              <span class="area-card__title">{{ cat.title }}</span>
              <span class="area-card__count">Coming soon</span>
            </div>
          </li>
        </ul>
        <a
          :href="userGuideUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="guide-link"
        >
          <v-icon icon="mdi-book-open-variant" size="20" aria-hidden="true" />
          <span>New here? Read the User Guide<span class="opens-new-tab"></span></span>
        </a>
      </section>

      <!-- Headline numbers -->
      <section
        v-if="statsConfig.length && !allStatsFailed"
        class="stats"
        aria-labelledby="stats-heading"
      >
        <h2 id="stats-heading" class="section-heading">At a glance</h2>
        <p class="stats__lede">
          Lancaster and Chester Counties combined, compared with South Carolina.
        </p>
        <ul class="stats__grid">
          <li
            v-for="(stat, i) in statsConfig"
            v-show="statResults[i] !== null"
            :key="`${stat.theme}-${stat.short_name}`"
            class="stat-tile"
          >
            <span
              v-if="themeFor(stat.theme)"
              class="stat-tile__icon-wrap"
              :style="{ '--area-color': areaColor(themeFor(stat.theme)) }"
              :title="themeFor(stat.theme).title"
            >
              <img
                :src="themeFor(stat.theme).icon"
                :alt="themeFor(stat.theme).title"
                class="stat-tile__icon"
              />
            </span>
            <template v-if="statResults[i]">
              <span class="stat-tile__label">{{ stat.label }}</span>
              <span class="stat-tile__value">{{ statResults[i]!.local }}</span>
              <span v-if="statResults[i]!.state" class="stat-tile__compare">
                South Carolina: {{ statResults[i]!.state }}
              </span>
              <span class="stat-tile__meta">
                <template v-if="statResults[i]!.period">{{ statResults[i]!.period }} · </template>
                <a
                  :href="mapHref(stat.theme)"
                  class="stat-tile__link"
                  @click="onMapLinkClick($event, stat.theme)"
                >See the map<span class="sr-only"> for {{ stat.label }}</span></a>
              </span>
            </template>
            <template v-else>
              <span class="stat-tile__label">{{ stat.label }}</span>
              <span class="stat-tile__value stat-tile__value--loading" aria-hidden="true">—</span>
              <span class="sr-only">Loading</span>
            </template>
          </li>
        </ul>
      </section>
    </v-container>

    <!-- About the data -->
    <footer class="about-data" aria-labelledby="about-data-heading">
      <v-container>
        <h2 id="about-data-heading" class="about-data__heading">About the data</h2>
        <p class="about-data__text">
          Most indicators come from the U.S. Census Bureau's American Community Survey (ACS)
          five-year estimates. ACS figures are survey estimates with margins of error, so small
          differences between neighborhoods or years may not be meaningful. The
          <a :href="userGuideUrl" target="_blank" rel="noopener noreferrer">User Guide<span class="opens-new-tab"></span></a>
          explains how to read them.
        </p>
        <p v-if="dataSources.length" class="about-data__text">
          <span class="about-data__label">Data sources (links open in a new tab):</span>{{ ' ' }}
          <template v-for="(src, i) in dataSources" :key="src.text">
            <a :href="src.url" target="_blank" rel="noopener noreferrer">{{ src.text }}</a><span v-if="i < dataSources.length - 1">, </span>
          </template>
        </p>
        <p class="about-data__credit">
          A project of the Arras Foundation. Built by North Arrow.
        </p>
      </v-container>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { inject, computed, ref, reactive, onMounted, onBeforeUnmount } from 'vue';
import axios from 'axios';
import { useThemeLevelStore } from '../stores/themeLevelStore';
import { useRouter } from 'vue-router';
import { resolveGoogleSheetsUrl } from '../utils/resolveGoogleSheetsUrl';
import { formatAndNormalizeGoogleSheetData } from '../utils/data-transformations';
import { useAccessibilityStore } from '../stores/accessibilityStore';

const mainConfig = inject('mainConfig') as any;
const categoryConfigs = inject('categoryConfigs') as Record<string, any>;
const arrasBranding = inject('arrasBranding', { colors: {} }) as any;
const sitePath = inject<string>('sitePath', '');
const router = useRouter();

const DEFAULT_USER_GUIDE_URL =
  'https://docs.google.com/document/d/e/2PACX-1vRBbRRWFZ8_CZCtEnmaZoKTS7zEhDdW7RYRjvIfojV2CrViYtdbrDBXPxgXVLHskqoaFTXS16Mt-JwQ/pub';

const categories = computed(() => mainConfig?.categories || []);
const title = computed(
  () => mainConfig?.landing_title || "Arras Foundation's Community Health Indicator Dashboard",
);
const subtitle = computed(() => mainConfig?.landing_subtitle || '');
const userGuideUrl = computed(() => mainConfig?.user_guide_url || DEFAULT_USER_GUIDE_URL);
const dataSources = computed(() =>
  Object.values(mainConfig?.data_sources || {}).filter(
    (s: any) => s && s.text && s.url,
  ) as { text: string; url: string }[],
);

const slideshowBase = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;

/* ---------- Hero slideshow ---------- */

type HeroSlide = { src: string; position?: string };
const heroSlides = computed<HeroSlide[]>(() => {
  const list = mainConfig?.landing_hero_images;
  if (Array.isArray(list) && list.length) {
    return list.filter((s: any) => s && s.src);
  }
  return mainConfig?.landing_hero_image ? [{ src: mainConfig.landing_hero_image }] : [];
});
const heroAlt = computed(() => mainConfig?.landing_hero_alt || 'Community photos');
const heroIntervalMs = computed(
  () => Math.max(3, Number(mainConfig?.landing_hero_interval_seconds) || 6) * 1000,
);

const accessibilityStore = useAccessibilityStore();
const prefersReducedMotion =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const heroIndex = ref(0);
// Only the current and next photo are downloaded; the rest load as they come up.
const heroLoaded = reactive(new Set<number>([0, 1]));
const heroPlaying = ref(!prefersReducedMotion && !accessibilityStore.enhancedVisual);
let heroTimer: ReturnType<typeof setInterval> | undefined;

function nextHeroSlide() {
  const n = heroSlides.value.length;
  if (n < 2) return;
  heroIndex.value = (heroIndex.value + 1) % n;
  heroLoaded.add((heroIndex.value + 1) % n);
}

function startHero() {
  stopHero();
  if (heroSlides.value.length > 1) {
    heroTimer = setInterval(nextHeroSlide, heroIntervalMs.value);
  }
}

function stopHero() {
  if (heroTimer) clearInterval(heroTimer);
  heroTimer = undefined;
}

function toggleHero() {
  heroPlaying.value = !heroPlaying.value;
  if (heroPlaying.value) {
    nextHeroSlide();
    startHero();
  } else {
    stopHero();
  }
}

onMounted(() => {
  if (heroPlaying.value) startHero();
});
onBeforeUnmount(stopHero);

function areaColor(cat: any): string {
  const key = cat?.style?.colors?.icon;
  return arrasBranding?.colors?.[key] || '#1d4389';
}

function themeFor(queryStr: string): any {
  return categories.value.find((c: any) => c.query_str === queryStr);
}

function indicatorCount(cat: any): number {
  return categoryConfigs?.[cat.query_str]?.indicators?.length || 0;
}

function exampleIndicators(cat: any): string[] {
  const inds = categoryConfigs?.[cat.query_str]?.indicators || [];
  return inds
    .map((i: any) => i.short_title)
    .filter(Boolean);
}

/* ---------- Headline stats ---------- */

type StatConfig = { theme: string; short_name: string; label: string; format?: string };
type StatResult = { local: string; state?: string; period?: string };

const statsConfig = computed<StatConfig[]>(() =>
  (mainConfig?.landing_stats || []).filter(
    (s: any) => s && s.theme && s.short_name && s.label,
  ),
);
// undefined = loading, null = failed (tile hidden), object = ready
const statResults = ref<(StatResult | null | undefined)[]>([]);
const allStatsFailed = computed(
  () => statResults.value.length > 0 && statResults.value.every((r) => r === null),
);

function formatValue(raw: string, prefix: string, shortFormat?: string): string {
  const n = Number(raw);
  if (!Number.isFinite(n)) return raw;
  const text =
    prefix === 'pct_'
      ? n.toLocaleString('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 })
      : n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return shortFormat ? shortFormat.replace('{{value}}', text) : text;
}

async function loadStat(stat: StatConfig): Promise<StatResult | null> {
  const indicator = categoryConfigs?.[stat.theme]?.indicators?.find(
    (i: any) => i.short_name === stat.short_name,
  );
  if (!indicator) {
    console.warn(`landing_stats: indicator ${stat.theme}/${stat.short_name} not found`);
    return null;
  }
  const url = resolveGoogleSheetsUrl(indicator, sitePath);
  if (!url) return null;
  const prefix: string = indicator.timeline?.yearValuePrefix || 'pct_';
  const shortFormat: string | undefined = stat.format ?? indicator.timeline?.yearValueShortFormat;

  const parsed = formatAndNormalizeGoogleSheetData((await axios.get(url)).data as any, prefix);
  const rowFor = (key: string) =>
    parsed.data.find(
      (r) => r.geoid?.toLowerCase() === key || (!r.geoid && r.name?.toLowerCase() === key),
    );
  const overall = rowFor('overall');
  const statewide = rowFor('statewide');
  if (!overall) return null;

  // Latest year with a value for the combined counties
  const years = parsed.headerShortNames
    .map((h, idx) => ({ h, idx, m: h.match(new RegExp(`^${prefix}(\\d{4})$`)) }))
    .filter((x) => x.m && overall[x.h] !== undefined && overall[x.h] !== '')
    .sort((a, b) => Number(b.m![1]) - Number(a.m![1]));
  const latest = years[0];
  if (!latest) return null;

  const label = parsed.headerLabels[latest.idx] || '';
  const periodMatch = label.match(/^\s*(\d{4})\s*-\s*(\d{4})/);
  const period = periodMatch
    ? `${periodMatch[1]}–${periodMatch[2]}`
    : latest.m![1];

  const stateRaw = statewide?.[latest.h];
  return {
    local: formatValue(overall[latest.h] as string, prefix, shortFormat),
    state: stateRaw ? formatValue(stateRaw, prefix, shortFormat) : undefined,
    period,
  };
}

onMounted(() => {
  statResults.value = statsConfig.value.map(() => undefined);
  statsConfig.value.forEach(async (stat, i) => {
    try {
      statResults.value[i] = await loadStat(stat);
    } catch (e) {
      console.warn(`landing_stats: could not load ${stat.short_name}`, e);
      statResults.value[i] = null;
    }
  });
});

function mapHref(queryStr: string): string {
  return `${slideshowBase}map?theme=${encodeURIComponent(queryStr)}`;
}

/** Plain clicks load the theme then route in-app; modified clicks (new tab etc.) use the href. */
function onMapLinkClick(e: MouseEvent, queryStr: string) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
    return;
  }
  e.preventDefault();
  navigateToMap(queryStr);
}

async function navigateToMap(queryStr: string) {
  const success = await useThemeLevelStore().setCurrentTheme(queryStr);
  if (!success) {
    return;
  }
  await router.push(`/map?theme=${queryStr}`);
}
</script>

<style scoped>
.landing {
  --ink: #1f2933;
  --ink-soft: #3e4c59;
  --line: #e1e5ea;
  --paper: #f7f8fa;
  --brand: #1d4389;
  background: #fff;
  color: var(--ink);
  min-height: 100%;
  text-align: left;
}

/* ---------- Hero ---------- */
.hero {
  position: relative;
  background-color: var(--brand);
  min-height: 340px;
  display: flex;
  overflow: hidden;
}

.hero__slides {
  position: absolute;
  inset: 0;
}

.hero__slide {
  position: absolute;
  inset: 0;
  background-size: cover;
  opacity: 0;
  transition: opacity 1.2s ease-in-out;
}

.hero__slide--active {
  opacity: 1;
}

.hero__toggle {
  position: absolute;
  right: 1rem;
  bottom: 1rem;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #fff;
  background: rgba(10, 24, 48, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.6);
  cursor: pointer;
}

.hero__toggle:hover {
  background: rgba(10, 24, 48, 0.8);
}

.hero__toggle:focus-visible {
  outline: 3px solid #fff;
  outline-offset: 2px;
}

.hero__scrim {
  position: relative;
  flex: 1;
  display: flex;
  align-items: flex-end;
  background: linear-gradient(
    to top,
    rgba(10, 24, 48, 0.82) 0%,
    rgba(10, 24, 48, 0.55) 45%,
    rgba(10, 24, 48, 0.1) 100%
  );
}

.hero__inner {
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  padding: 3rem 16px 2.25rem; /* lines up with the body text below */
}

.hero__title {
  color: #fff;
  font-size: clamp(1.75rem, 3.2vw, 2.75rem);
  line-height: 1.15;
  font-weight: 700;
  margin: 0;
  max-width: 22ch;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
}

.hero__subtitle {
  color: rgba(255, 255, 255, 0.92);
  font-size: clamp(1rem, 1.5vw, 1.25rem);
  margin: 0.5rem 0 0;
}

/* ---------- Body ---------- */
.landing__body {
  max-width: 1200px;
  padding-top: 2.5rem;
  padding-bottom: 3rem;
}

.section-heading {
  font-size: 1.5rem;
  font-weight: 700;
  margin: 0 0 1rem;
  color: var(--ink);
}

.intro__text {
  font-size: 1.0625rem;
  line-height: 1.65;
  color: var(--ink-soft);
  text-align: left;
  margin: 0 0 2.5rem;
}

/* ---------- Area cards ---------- */
.areas__grid,
.stats__grid {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 1rem;
}

.areas__grid {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

.area-card {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 1.25rem 1.25rem 1rem;
  background: #fff;
  border: 1px solid var(--line);
  border-top: 4px solid var(--area-color, var(--brand));
  border-radius: 10px;
  color: var(--ink);
  text-decoration: none;
  transition: box-shadow 0.2s ease, transform 0.2s ease;
}

.area-card:hover {
  box-shadow: 0 8px 20px rgba(16, 24, 40, 0.12);
  transform: translateY(-2px);
}

.area-card:focus-visible {
  outline: 3px solid var(--brand);
  outline-offset: 2px;
}

.area-card__icon-wrap {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--area-color, #1d4389) 12%, white);
  margin-bottom: 0.25rem;
}

.area-card__icon {
  width: 26px;
  height: 26px;
  object-fit: contain;
}

.area-card__title {
  font-size: 1.125rem;
  font-weight: 700;
  line-height: 1.25;
}

.area-card__count {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ink-soft);
}

.area-card__examples {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  font-size: 0.875rem;
  line-height: 1.45;
  color: var(--ink-soft);
}

.area-card__example {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.area-card__example::before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--area-color, #1d4389);
  margin-right: 0.5rem;
  vertical-align: middle;
}

.area-card__more {
  font-weight: 600;
  color: var(--ink-soft);
}

.area-card__cta {
  margin-top: auto;
  padding-top: 0.75rem;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--brand);
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.area-card--disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.guide-link {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 1.25rem;
  font-weight: 600;
  color: var(--brand);
  text-decoration: none;
}

.guide-link:hover span {
  text-decoration: underline;
}

/* ---------- Stats ---------- */
.stats {
  margin-top: 3rem;
}

.stats__lede {
  margin: -0.5rem 0 1rem;
  color: var(--ink-soft);
}

.stats__grid {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

.stat-tile {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 1.25rem 1rem;
  background: var(--paper);
  border-radius: 10px;
  height: 100%;
}

.stat-tile__icon-wrap {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #fff;
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--area-color, #1d4389) 45%, white);
  margin-bottom: 0.25rem;
}

.stat-tile__icon {
  width: 22px;
  height: 22px;
  object-fit: contain;
}

.stat-tile__label {
  font-size: 0.9375rem;
  line-height: 1.35;
  color: var(--ink-soft);
  flex: 1;
}

.stat-tile__value {
  font-size: 2rem;
  font-weight: 700;
  line-height: 1.1;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.stat-tile__value--loading {
  color: #b8c0c9;
}

.stat-tile__compare {
  font-size: 0.9375rem;
  color: var(--ink);
}

.stat-tile__meta {
  font-size: 0.8125rem;
  color: var(--ink-soft);
}

.stat-tile__link {
  color: var(--brand);
  font-weight: 600;
}

/* ---------- About the data ---------- */
.about-data {
  background: var(--paper);
  border-top: 1px solid var(--line);
  padding: 2.5rem 0 3rem;
}

.about-data .v-container {
  max-width: 1200px;
}

.about-data__heading {
  font-size: 1.125rem;
  font-weight: 700;
  margin: 0 0 0.75rem;
}

.about-data__text {
  font-size: 0.9375rem;
  line-height: 1.6;
  color: var(--ink-soft);
  margin: 0 0 0.75rem;
}

.about-data__label {
  font-weight: 600;
  color: var(--ink);
}

.about-data a {
  color: var(--brand);
}

.about-data__credit {
  font-size: 0.875rem;
  color: var(--ink-soft);
  margin: 1.25rem 0 0;
}

/* ---------- Responsive ---------- */
@media (max-width: 1440px) and (min-width: 701px) {
  .hero__inner {
    padding-left: 8rem; /* keep the title clear of the floating menu rail */
  }
}

@media (max-width: 1100px) {
  .areas__grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .stats__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .hero__inner {
    padding: 6rem 1.25rem 1.75rem; /* the menu rail sits top-left on small screens */
  }
  .areas__grid,
  .stats__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero__slide {
    transition: none;
  }
  .area-card {
    transition: none;
  }
  .area-card:hover {
    transform: none;
  }
}
</style>
