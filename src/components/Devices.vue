<template>
  <section class="section devices" id="devices">
    <div class="container">
      <div class="section-head" v-reveal>
        <span class="section-tag">{{ devicesSection.tag }}</span>
        <h2 class="section-title">{{ devicesSection.title }}</h2>
        <p class="section-desc">{{ devicesSection.desc }}</p>
      </div>

      <div class="devices-grid">
        <a
          class="device-card"
          v-reveal
          v-for="d in devices"
          :key="d.name"
          href="#pricing"
        >
          <div class="device-icon">
            <Icon :name="d.icon" />
          </div>
          <h3>{{ d.name }}</h3>
          <p>{{ d.desc }}</p>
          <span class="device-link">{{ d.link }}</span>
        </a>
      </div>
    </div>
  </section>
</template>

<script setup>
import { devicesSection, devices } from "../data/site.js";
import Icon from "./Icon.vue";
</script>