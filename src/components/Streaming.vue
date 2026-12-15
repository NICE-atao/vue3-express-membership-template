<template>
  <section class="section streaming" id="streaming">
    <div class="container">
      <div class="streaming-inner">
        <div class="streaming-copy" v-reveal>
          <span class="section-tag">{{ streamingSection.tag }}</span>
          <h2 class="section-title">
            {{ streamingSection.title }}<br />{{ streamingSection.titleLine2 }}
          </h2>
          <p class="section-desc">{{ streamingSection.desc }}</p>
          <ul class="check-list">
            <li v-for="check in streamingSection.checks" :key="check">
              {{ check }}
            </li>
          </ul>
        </div>

        <div class="streaming-visual" v-reveal>
          <div
            class="app-tile"
            :class="app.tile"
            v-for="app in apps"
            :key="app.name"
          >
            <span>{{ app.symbol }}</span>
            <small>{{ app.name }}</small>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { streamingSection, apps } from "../data/site.js";
</script>