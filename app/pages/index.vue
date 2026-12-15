<script setup lang="ts">
useSeoMeta({
  title: 'TaskLancer',
  ogTitle: 'TaskLancer',
  description: 'Track your time and create printable invoices in multiple currencies.',
})
</script>

<template>
  <div class="grid gap-6">
    <section>
      <div class="mb-3">
        <h2>Time Worked</h2>
        <p class="text-stone-600">Track hours for each project.</p>
      </div>
      <WorkTimer />
    </section>
    <section>
      <div class="mb-3">
        <h2>Invoice Generation</h2>
        <p class="text-stone-600">Generate invoices for your clients.</p>
      </div>
      <InvoiceGenerator />
    </section>
  </div>
</template>
