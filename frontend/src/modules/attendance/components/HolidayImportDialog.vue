<script setup lang="ts">
import { format, parseISO } from 'date-fns'
import { FileSpreadsheet, Globe, Loader2, Search, Upload } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { getErrorMessage } from '@/lib/http'
import { type HolidayCountry, type HolidayInput, attendanceApi } from '../attendance.api'
import { holidayVisualFor } from '../holiday-icons'
import { SHEET_DIALOG, SHEET_FOOTER_ROW } from '../utils'

interface PreviewItem extends HolidayInput {
  selected: boolean
  exists: boolean
}

const props = defineProps<{
  open: boolean
  mode: 'online' | 'file'
  year: number
  existingDates: string[]
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  imported: []
}>()

const countries = ref<HolidayCountry[]>([])
const loadingCountries = ref(false)
const countrySearch = ref('')
const selectedCountry = ref('')

const fileName = ref('')
const loadingItems = ref(false)
const importing = ref(false)
const items = ref<PreviewItem[]>([])
const fileInput = ref<HTMLInputElement | null>(null)

const existingSet = computed(() => new Set(props.existingDates))

const filteredCountries = computed(() => {
  const q = countrySearch.value.trim().toLowerCase()
  if (!q) return countries.value
  return countries.value.filter((c) => c.name.toLowerCase().includes(q) || c.countryCode.toLowerCase().includes(q))
})

const selectedItems = computed(() => items.value.filter((item) => item.selected && !item.exists))
const importableCount = computed(() => items.value.filter((item) => !item.exists).length)

function setPreview(list: HolidayInput[]) {
  items.value = list.map((h) => {
    const exists = existingSet.value.has(h.date)
    return { ...h, exists, selected: !exists }
  })
}

async function loadCountries() {
  if (countries.value.length) return
  loadingCountries.value = true
  try {
    countries.value = await attendanceApi.holidayCountries()
  } catch (failure) {
    toast.error(getErrorMessage(failure))
  } finally {
    loadingCountries.value = false
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    items.value = []
    fileName.value = ''
    selectedCountry.value = ''
    countrySearch.value = ''
    if (props.mode === 'online') void loadCountries()
  },
)

async function pickCountry(country: HolidayCountry) {
  selectedCountry.value = country.countryCode
  loadingItems.value = true
  items.value = []
  try {
    const list = await attendanceApi.onlineHolidays(country.countryCode, props.year)
    setPreview(list)
    if (!list.length) toast.info(`No public holidays found for ${country.name} in ${props.year}`)
  } catch (failure) {
    toast.error(getErrorMessage(failure))
  } finally {
    loadingItems.value = false
  }
}

async function handleFile(file: File | undefined) {
  if (!file) return
  fileName.value = file.name
  loadingItems.value = true
  items.value = []
  try {
    const list = await attendanceApi.parseHolidayFile(file, props.year)
    setPreview(list)
    if (!list.length) toast.info('No holiday dates were found in that file. Make sure each row has a date and holiday name.')
  } catch (failure) {
    toast.error(getErrorMessage(failure))
  } finally {
    loadingItems.value = false
    if (fileInput.value) fileInput.value.value = ''
  }
}

function onFileChange(event: Event) {
  const target = event.target as HTMLInputElement
  void handleFile(target.files?.[0])
}

function toggleAll(checked: boolean) {
  items.value.forEach((item) => {
    if (!item.exists) item.selected = checked
  })
}

async function confirmImport() {
  if (!selectedItems.value.length) return
  importing.value = true
  try {
    const payload = selectedItems.value.map(({ date, name, isOptional }) => ({ date, name, isOptional }))
    const res = await attendanceApi.importHolidays(payload)
    toast.success(`Imported ${res.added} ${res.added === 1 ? 'holiday' : 'holidays'}${res.skipped ? ` (${res.skipped} skipped)` : ''}`)
    emit('imported')
    emit('update:open', false)
  } catch (failure) {
    toast.error(getErrorMessage(failure))
  } finally {
    importing.value = false
  }
}

const shortDate = (date: string) => {
  try {
    return format(parseISO(date), 'd MMM yyyy (EEE)')
  } catch {
    return date
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(value: boolean) => emit('update:open', value)">
    <DialogContent :class="['sm:max-w-xl', SHEET_DIALOG]">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <Globe v-if="mode === 'online'" class="size-4 text-primary" />
          <FileSpreadsheet v-else class="size-4 text-primary" />
          {{ mode === 'online' ? `Import public holidays (${year})` : `Import holidays from file (${year})` }}
        </DialogTitle>
        <DialogDescription>
          {{
            mode === 'online'
              ? 'Click a country to fetch its public holidays from the online source, then pick which ones to add.'
              : 'Upload an Excel (.xlsx, .xls), CSV, PDF, ODT, DOCX, or text file with holiday dates and names.'
          }}
        </DialogDescription>
      </DialogHeader>

      <div class="space-y-3">
        <!-- Online country picker -->
        <template v-if="mode === 'online'">
          <div class="relative">
            <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              v-model="countrySearch"
              class="pl-9 pointer-coarse:h-10"
              placeholder="Search country (e.g. India, United States, United Kingdom)..."
              aria-label="Search country"
            />
          </div>
          <div v-if="loadingCountries" class="flex items-center gap-2 py-4 text-xs text-muted-foreground">
            <Loader2 class="size-4 animate-spin" /> Loading countries...
          </div>
          <div v-else class="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-lg border bg-muted/20 p-2">
            <button
              v-for="country in filteredCountries"
              :key="country.countryCode"
              type="button"
              class="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors pointer-coarse:min-h-9"
              :class="
                selectedCountry === country.countryCode
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:bg-accent'
              "
              @click="pickCountry(country)"
            >
              {{ country.name }}
            </button>
            <p v-if="!filteredCountries.length" class="w-full py-2 text-center text-xs text-muted-foreground">No matching country</p>
          </div>
        </template>

        <!-- File uploader -->
        <template v-else>
          <input
            ref="fileInput"
            type="file"
            class="hidden"
            aria-label="Upload holiday file"
            accept=".xlsx,.xls,.ods,.csv,.tsv,.pdf,.odt,.docx,.txt"
            @change="onFileChange"
          />
          <button
            type="button"
            class="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-muted/20 px-4 py-6 text-center transition-colors hover:border-primary/50 hover:bg-muted/40"
            @click="fileInput?.click()"
          >
            <Upload class="size-5 text-muted-foreground" />
            <span class="text-sm font-medium">{{ fileName || 'Choose a holiday file to upload' }}</span>
            <span class="text-xs text-muted-foreground">Supports .xlsx, .xls, .ods, .csv, .pdf, .odt, .docx, .txt</span>
          </button>
        </template>

        <!-- Loading preview -->
        <div v-if="loadingItems" class="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 class="size-4 animate-spin" />
          {{ mode === 'online' ? 'Fetching public holidays...' : 'Reading holidays from file...' }}
        </div>

        <!-- Preview list -->
        <div v-else-if="items.length" class="space-y-2">
          <div class="flex items-center justify-between text-xs text-muted-foreground">
            <span>Found {{ items.length }} {{ items.length === 1 ? 'holiday' : 'holidays' }} ({{ selectedItems.length }} selected)</span>
            <div v-if="importableCount > 0" class="flex gap-2">
              <button type="button" class="font-medium text-primary hover:underline" @click="toggleAll(true)">Select all</button>
              <button type="button" class="hover:underline" @click="toggleAll(false)">Clear</button>
            </div>
          </div>

          <ul class="max-h-64 divide-y overflow-y-auto rounded-lg border bg-card">
            <li v-for="item in items" :key="item.date" class="flex items-center gap-3 px-3 py-2 text-sm" :class="item.exists && 'opacity-60'">
              <input
                v-model="item.selected"
                type="checkbox"
                class="size-4 shrink-0 accent-primary"
                :disabled="item.exists"
                :aria-label="`Select ${item.name}`"
              />
              <div
                class="flex size-8 shrink-0 items-center justify-center rounded-lg"
                :class="holidayVisualFor(item.name).tone"
                aria-hidden="true"
              >
                <component :is="holidayVisualFor(item.name).icon" class="size-4" />
              </div>
              <div class="min-w-0 flex-1">
                <p class="truncate font-medium">{{ item.name }}</p>
                <p class="text-xs text-muted-foreground tabular-nums">{{ shortDate(item.date) }}</p>
              </div>
              <Badge v-if="item.exists" variant="secondary" class="shrink-0 rounded-full text-[11px]">Already added</Badge>
              <button
                v-else
                type="button"
                class="shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors"
                :class="item.isOptional ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'border-border text-muted-foreground hover:text-foreground'"
                @click="item.isOptional = !item.isOptional"
              >
                {{ item.isOptional ? 'Optional' : 'Company' }}
              </button>
            </li>
          </ul>
        </div>
      </div>

      <DialogFooter :class="SHEET_FOOTER_ROW">
        <Button type="button" variant="outline" class="pointer-coarse:h-10" @click="emit('update:open', false)">Cancel</Button>
        <Button
          type="button"
          class="pointer-coarse:h-10"
          :loading="importing"
          :disabled="!selectedItems.length"
          @click="confirmImport"
        >
          Import {{ selectedItems.length || '' }} {{ selectedItems.length === 1 ? 'holiday' : 'holidays' }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
