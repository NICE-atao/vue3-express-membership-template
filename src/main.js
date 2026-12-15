import { createApp } from "vue";
import App from "./App.vue";
import router from "./router/index.js";
import { reveal } from "./directives/reveal.js";
import "./style.css";

const app = createApp(App);

// 全局注册 v-reveal 滚动显现指令
app.directive("reveal", reveal);

app.use(router);
app.mount("#app");