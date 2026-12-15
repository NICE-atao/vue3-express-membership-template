<template>
  <section class="stats" id="stats">
    <div class="container">
      <div class="stats-grid" ref="gridRef">
        <div class="stat" v-reveal v-for="(item, i) in stats" :key="item.label">
          <span class="stat-num">{{ formatValue(item, current[i]) }}</span>
          <span class="stat-label">{{ item.label }}</span>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from "vue";
import { stats } from "../data/site.js";

const gridRef = ref(null);
const current = ref(stats.map(() => 0));

let observer = null;
let rafId = null;
let started = false;

function formatValue(item, val) {
  const decimals = item.decimals || 0;
  const num =
    decimals > 0 ? val.toFixed(decimals) : Math.round(val).toLocaleString();
  return num + (item.suffix || "");
}

function runAnimations() {
  const duration = 1600;
  const start = performance.now();

  function frame(now) {
    const progress = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3); // easeOutCubic
    current.value = stats.map((s) => s.value * eased);
    if (progress < 1) {
      rafId = requestAnimationFrame(frame);
    } else {
      current.value = stats.map((s) => s.value);
    }
  }

  rafId = requestAnimationFrame(frame);
}

onMounted(() => {
  if (!("IntersectionObserver" in window)) {
    current.value = stats.map((s) => s.value);
    return;
  }

  observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && !started) {
          started = true;
          runAnimations();
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.4 }
  );

  if (gridRef.value) observer.observe(gridRef.value);
});

onUnmounted(() => {
  if (observer) observer.disconnect();
  if (rafId) cancelAnimationFrame(rafId);
});
</script>