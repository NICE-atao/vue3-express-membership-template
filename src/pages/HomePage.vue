<template>
  <Navbar />
  <NoticeBar />
  <main>
    <Hero />
    <Stats />
    <Features />
    <Devices />
    <Streaming />
    <Pricing />
    <Faq />
    <Cta />
  </main>
  <Footer />
</template>

<script setup>
import Navbar from "../components/Navbar.vue";
import NoticeBar from "../components/NoticeBar.vue";
import Hero from "../components/Hero.vue";
import Stats from "../components/Stats.vue";
import Features from "../components/Features.vue";
import Devices from "../components/Devices.vue";
import Streaming from "../components/Streaming.vue";
import Pricing from "../components/Pricing.vue";
import Faq from "../components/Faq.vue";
import Cta from "../components/Cta.vue";
import Footer from "../components/Footer.vue";
</script>