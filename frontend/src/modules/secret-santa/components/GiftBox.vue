<script setup lang="ts">
defineProps<{ open?: boolean; shake?: boolean }>()
</script>

<template>
  <div class="gift" :class="{ open, shake }" aria-hidden="true">
    <span class="spark spark-a" />
    <span class="spark spark-b" />
    <span class="spark spark-c" />
    <div class="lid">
      <span class="ribbon lid-ribbon" />
      <span class="bow bow-left" />
      <span class="bow bow-right" />
      <span class="knot" />
    </div>
    <div class="box">
      <span class="inside" />
      <span class="ribbon" />
    </div>
  </div>
</template>

<style scoped>
.gift {
  position: relative;
  width: 140px;
  height: 148px;
  animation: gift-idle 3.2s ease-in-out infinite;
}
.box,
.lid {
  position: absolute;
  border-radius: 12px;
}
.box {
  top: 62px;
  left: 20px;
  width: 100px;
  height: 72px;
  overflow: hidden;
  background: linear-gradient(180deg, #e11d2e, #b11222);
  box-shadow: 0 16px 28px rgb(20 38 29 / 0.22);
}
.inside {
  position: absolute;
  inset: 0 0 auto;
  height: 18px;
  background: #7f1020;
  opacity: 0;
  transition: opacity 280ms ease;
}
.lid {
  top: 36px;
  left: 14px;
  width: 112px;
  height: 28px;
  background: linear-gradient(180deg, #f3cc78, #d7a441);
  box-shadow: 0 4px 0 rgb(140 90 20 / 0.18);
  transform-origin: 12% 80%;
  transition: transform 560ms cubic-bezier(0.2, 0.85, 0.2, 1);
  z-index: 2;
}
.ribbon {
  position: absolute;
  top: 0;
  left: 44px;
  width: 12px;
  height: 100%;
  background: #f6d48d;
}
.lid-ribbon {
  left: 50px;
}
.bow {
  position: absolute;
  top: -15px;
  width: 24px;
  height: 22px;
  border: 5px solid #f6d48d;
  border-radius: 999px;
}
.bow-left {
  left: 32px;
}
.bow-right {
  right: 32px;
}
.knot {
  position: absolute;
  top: -8px;
  left: 48px;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: #fff6dc;
  z-index: 1;
}
.spark {
  position: absolute;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #f5d08a;
  opacity: 0;
}
.spark-a { top: 22px; left: 16px; }
.spark-b { top: 10px; right: 20px; }
.spark-c { top: 40px; right: 6px; }
.open .lid {
  transform: translateY(-38px) rotate(-16deg);
}
.open .inside {
  opacity: 1;
}
.open .spark {
  animation: pop 700ms ease-out forwards;
}
.open .spark-b { animation-delay: 80ms; }
.open .spark-c { animation-delay: 140ms; }
.shake {
  animation: shake 900ms ease-in-out infinite;
}
@keyframes gift-idle {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-5px); }
}
@keyframes shake {
  0%, 100% { transform: rotate(0deg); }
  25% { transform: rotate(-5deg); }
  75% { transform: rotate(5deg); }
}
@keyframes pop {
  0% { opacity: 0; transform: scale(0.4) translateY(8px); }
  40% { opacity: 1; }
  100% { opacity: 0; transform: scale(1) translateY(-18px); }
}
@media (prefers-reduced-motion: reduce) {
  .gift,
  .lid,
  .inside,
  .shake,
  .open .spark {
    animation: none;
    transition: none;
  }
  .open .lid {
    transform: none;
  }
}
</style>
