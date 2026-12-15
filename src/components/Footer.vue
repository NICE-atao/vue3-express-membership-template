<template>
  <footer class="footer">
    <div class="container">
      <div class="footer-grid">
        <div class="footer-brand">
          <a href="#hero" class="brand">
            <span class="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path
                  d="M12 2L3 7v10l9 5 9-5V7l-9-5z"
                  stroke="url(#lg)"
                  stroke-width="1.6"
                  stroke-linejoin="round"
                />
                <circle cx="12" cy="12" r="2.4" fill="url(#lg)" />
              </svg>
            </span>
            <span class="brand-text">
              <strong>{{ brand.name }}</strong>
              <em>{{ brand.nameEn }}</em>
            </span>
          </a>
          <p>{{ footer.intro }}</p>
        </div>

        <div class="footer-col" v-for="col in footer.columns" :key="col.title">
          <h4>{{ col.title }}</h4>
          <a v-for="link in col.links" :key="link.label" :href="link.href">
            {{ link.label }}
          </a>
        </div>
      </div>

      <div class="footer-bottom">
        <p>
          © {{ footer.copyrightStart }} - <span id="year">{{ year }}</span>
          RioLU.443 精靈學院. All Rights Reserved.
        </p>
        <p class="footer-links">
          <a href="#">服务条款</a><span>·</span><a href="#">隐私政策</a>
        </p>
      </div>
    </div>
  </footer>
</template>

<script setup>
import { brand, footer } from "../data/site.js";

const year = new Date().getFullYear();
</script>