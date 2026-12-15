<template>
  <section class="section features" id="features">
    <div class="container">
      <div class="section-head" v-reveal>
        <span class="section-tag">{{ featuresSection.tag }}</span>
        <h2 class="section-title">
          为你<span class="gradient-text">{{ featuresSection.titleGradient }}</span
          >的服务
        </h2>
        <p class="section-desc">{{ featuresSection.desc }}</p>
      </div>

      <div class="features-grid">
        <article class="feature-card" v-reveal v-for="f in features" :key="f.title">
          <div class="feature-icon" :class="'icon-' + f.color">
            <Icon :name="f.icon" />
          </div>
          <h3>{{ f.title }}</h3>
          <p>{{ f.desc }}</p>
        </article>
      </div>
    </div>
  </section>
</template>

<script setup>
import { featuresSection, features } from "../data/site.js";
import Icon from "./Icon.vue";
</script>