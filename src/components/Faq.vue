<template>
  <section class="section faq" id="faq">
    <div class="container container-narrow">
      <div class="section-head" v-reveal>
        <span class="section-tag">{{ faqSection.tag }}</span>
        <h2 class="section-title">{{ faqSection.title }}</h2>
      </div>

      <div class="faq-list">
        <details
          class="faq-item"
          v-reveal
          v-for="(faq, i) in faqs"
          :key="faq.q"
          :ref="(el) => setRef(i, el)"
          @toggle="onToggle(i, $event)"
        >
          <summary>
            {{ faq.q }}
            <Icon name="chevron-down" class="faq-arrow" />
          </summary>
          <div class="faq-body">
            <p>{{ faq.a }}</p>
          </div>
        </details>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, computed, onMounted } from "vue";
import {
  faqSection as staticFaqSection,
  faqs as staticFaqs,
} from "../data/site.js";
import { homeContent, loadHomeContent } from "../composables/useSiteContent.js";
import Icon from "./Icon.vue";

// 动态内容（后台「官网内容」页可编辑），接口不可用时回退默认值
const faqSection = computed(() => ({
  ...staticFaqSection,
  ...homeContent.value.faqSection,
}));
const faqs = computed(() =>
  homeContent.value.faqs.length ? homeContent.value.faqs : staticFaqs
);

onMounted(() => loadHomeContent());

const itemRefs = ref([]);

function setRef(i, el) {
  if (el) itemRefs.value[i] = el;
}

function onToggle(i, event) {
  // 手风琴：展开某一项时收起其他项
  if (event.target.open) {
    itemRefs.value.forEach((el, idx) => {
      if (idx !== i && el) el.open = false;
    });
  }
}
</script>