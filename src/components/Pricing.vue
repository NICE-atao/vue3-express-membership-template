<template>
  <section class="section pricing" id="pricing">
    <div class="container">
      <div class="section-head" v-reveal>
        <span class="section-tag">{{ pricingSection.tag }}</span>
        <h2 class="section-title">
          选择适合你的<span class="gradient-text">{{
            pricingSection.titleGradient
          }}</span>
        </h2>
        <p class="section-desc">{{ pricingSection.desc }}</p>
      </div>

      <div class="pricing-grid">
        <article
          class="price-card"
          :class="{ featured: plan.featured }"
          v-reveal
          v-for="plan in plans"
          :key="plan.name"
        >
          <span class="price-badge" v-if="plan.badge">{{ plan.badge }}</span>
          <header class="price-head">
            <h3>{{ plan.name }}</h3>
            <p class="price-desc">{{ plan.desc }}</p>
          </header>
          <div class="price-amount">
            <span class="currency">¥</span>
            <span class="value">{{ plan.price }}</span>
            <span class="period">{{ plan.period }}</span>
          </div>
          <ul class="price-list">
            <li v-for="item in plan.items" :key="item">
              <Icon name="check" class="check" />
              {{ item }}
            </li>
          </ul>
          <a
            href="#"
            class="btn btn-block"
            :class="plan.featured ? 'btn-primary' : 'btn-outline'"
          >
            {{ plan.cta }}
          </a>
        </article>
      </div>

      <p class="pricing-note" v-reveal>{{ pricingSection.note }}</p>
    </div>
  </section>
</template>

<script setup>
import { pricingSection, plans } from "../data/site.js";
import Icon from "./Icon.vue";
</script>