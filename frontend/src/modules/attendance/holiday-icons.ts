import {
  Award,
  CalendarHeart,
  Flag,
  Flame,
  Gift,
  Hammer,
  Heart,
  Moon,
  Palette,
  Sparkles,
  Sun,
} from 'lucide-vue-next'
import type { Component } from 'vue'

export interface HolidayVisual {
  icon: Component
  tone: string
}

const RULES: Array<{ match: RegExp; icon: Component; tone: string }> = [
  { match: /\b(new year|eve)\b/i, icon: Sparkles, tone: 'bg-violet-500/12 text-violet-600 dark:text-violet-400' },
  { match: /\b(sankranti|pongal|ugadi|onam|baisakhi|lohri|bihu|harvest|thanksgiving|summer|solstice)\b/i, icon: Sun, tone: 'bg-amber-500/12 text-amber-600 dark:text-amber-400' },
  { match: /\b(republic|independence|national|constitution|liberation|bastille|flag|anzac|memorial|veterans|freedom|unity|victory|king|queen|monarch)\b/i, icon: Flag, tone: 'bg-sky-500/12 text-sky-600 dark:text-sky-400' },
  { match: /\b(holi|carnival|spring|flower|cherry)\b/i, icon: Palette, tone: 'bg-pink-500/12 text-pink-600 dark:text-pink-400' },
  { match: /\b(diwali|deepavali|dussehra|vijayadashami|navratri|shivaratri|ganesh|janmashtami|ram navami|guru nanak|hanukkah|lantern|light|buddha|mahavir)\b/i, icon: Flame, tone: 'bg-orange-500/12 text-orange-600 dark:text-orange-400' },
  { match: /\b(eid|id-ul|ramzan|ramadan|bakrid|muharram|milad|hijri|crescent|moon|mid-autumn)\b/i, icon: Moon, tone: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400' },
  { match: /\b(christmas|xmas|boxing|santa|winter|yule)\b/i, icon: Gift, tone: 'bg-red-500/12 text-red-600 dark:text-red-400' },
  { match: /\b(good friday|easter|ascension|pentecost|whit|saints|corpus|assumption|epiphany|valentine)\b/i, icon: Heart, tone: 'bg-rose-500/12 text-rose-600 dark:text-rose-400' },
  { match: /\b(may day|labour|labor|workers)\b/i, icon: Hammer, tone: 'bg-slate-500/12 text-slate-600 dark:text-slate-300' },
  { match: /\b(gandhi|ambedkar|luther|human rights|peace|heritage|heroes|founders|presidents|martin)\b/i, icon: Award, tone: 'bg-teal-500/12 text-teal-600 dark:text-teal-400' },
]

export function holidayVisualFor(name: string): HolidayVisual {
  const hit = RULES.find((rule) => rule.match.test(name))
  return hit
    ? { icon: hit.icon, tone: hit.tone }
    : { icon: CalendarHeart, tone: 'bg-primary/10 text-primary' }
}
