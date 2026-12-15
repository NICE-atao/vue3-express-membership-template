<template>
  <section class="hero" id="hero">
    <div class="hero-bg" aria-hidden="true">
      <div class="orb orb-1"></div>
      <div class="orb orb-2"></div>
      <div class="orb orb-3"></div>
      <div class="grid-overlay"></div>
    </div>

    <div class="container hero-inner">
      <div class="hero-copy">
        <span class="eyebrow">
          <span class="pulse-dot"></span>
          {{ hero.eyebrow }}
        </span>
        <h1 class="hero-title">
          {{ hero.titleTop }}<br />
          <span class="gradient-text">{{ hero.titleGradient }}</span>
        </h1>
        <p class="hero-sub">{{ hero.subtitle }}</p>
        <div class="hero-cta">
          <a :href="hero.ctaPrimary.href" class="btn btn-primary btn-lg">
            {{ hero.ctaPrimary.text }}
            <Icon name="arrow-right" class="icon" />
          </a>
          <a :href="hero.ctaSecondary.href" class="btn btn-outline btn-lg">
            {{ hero.ctaSecondary.text }}
          </a>
        </div>
        <div class="hero-trust">
          <template v-for="(item, i) in hero.trust" :key="item.strong">
            <div class="trust-divider" v-if="i > 0"></div>
            <div class="trust-item">
              <strong>{{ item.strong }}</strong>
              <span>{{ item.span }}</span>
            </div>
          </template>
        </div>
      </div>

      <div class="hero-visual" aria-hidden="true">
        <div class="globe">
          <div class="globe-ring ring-1"></div>
          <div class="globe-ring ring-2"></div>
          <div class="globe-ring ring-3"></div>
          <div class="globe-core">
            <svg viewBox="0 0 24 24" fill="none">
              <path
                d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 0c2.5 2.8 4 6.3 4 10s-1.5 7.2-4 10c-2.5-2.8-4-6.3-4-10s1.5-7.2 4-10zM2.5 9h19M2.5 15h19"
                stroke="url(#lg2)"
                stroke-width="1.2"
              />
            </svg>
          </div>
          <span class="node node-a"></span>
          <span class="node node-b"></span>
          <span class="node node-c"></span>
          <span class="node node-d"></span>
        </div>
        <div
          v-for="card in hero.floatCards"
          :key="card.strong"
          class="float-card"
          :class="
            card.position === 'top-left' ? 'float-card-1' : 'float-card-2'
          "
        >
          <span class="fc-icon">{{ card.icon }}</span>
          <div>
            <strong>{{ card.strong }}</strong>
            <small>{{ card.small }}</small>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted } from "vue";
import { hero as staticHero } from "../data/site.js";
import { homeContent, loadHomeContent } from "../composables/useSiteContent.js";
import Icon from "./Icon.vue";

// 动态文案（后台可编辑） + 静态结构（trust/floatCards/按钮链接等）合并
const hero = computed(() => {
  const dyn = homeContent.value.hero;
  return {
    ...staticHero,
    eyebrow: dyn.eyebrow || staticHero.eyebrow,
    titleTop: dyn.titleTop || staticHero.titleTop,
    titleGradient: dyn.titleGradient || staticHero.titleGradient,
    subtitle: dyn.subtitle || staticHero.subtitle,
    ctaPrimary: {
      ...staticHero.ctaPrimary,
      text: dyn.ctaPrimaryText || staticHero.ctaPrimary.text,
    },
    ctaSecondary: {
      ...staticHero.ctaSecondary,
      text: dyn.ctaSecondaryText || staticHero.ctaSecondary.text,
    },
  };
});

onMounted(() => loadHomeContent());
</script>