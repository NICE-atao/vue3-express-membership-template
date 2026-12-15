<template>
  <section class="cta-section" id="cta">
    <div class="container">
      <div class="cta-box" v-reveal>
        <div class="cta-glow" aria-hidden="true"></div>
        <h2>
          {{ cta.title }}<br class="mobile-only" />{{ cta.titleLine2 }}
        </h2>
        <p>{{ cta.subtitle }}</p>
        <div class="cta-actions">
          <a :href="cta.primary.href" class="btn btn-primary btn-lg">{{
            cta.primary.text
          }}</a>
          <a :href="cta.secondary.href" class="btn btn-outline btn-lg">{{
            cta.secondary.text
          }}</a>
        </div>
        <div class="cta-meta">
          <span v-for="m in cta.meta" :key="m">{{ m }}</span>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { cta } from "../data/site.js";
</script>