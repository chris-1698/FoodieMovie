// migrate-stock.js
// Crea un documento `productStock` por producto real y enlaza a él todas sus
// versiones de idioma (usando los documentos translation.metadata del plugin).
//
// Uso (desde la carpeta del Studio):
//   npx sanity exec migrate-stock.js --with-user-token              -> simulación (no escribe nada)
//   npx sanity exec migrate-stock.js --with-user-token -- --commit  -> aplica los cambios
//
// Es idempotente: se puede ejecutar varias veces sin duplicar nada.

import { getCliClient } from 'sanity/cli'

const client = getCliClient({ apiVersion: '2023-05-03' })

// Idioma del que se toma el stock inicial cuando ES y EN difieren
const SOURCE_LANG = 'es'
const DRY_RUN = !process.argv.includes('--commit')

async function main() {
  console.log(DRY_RUN ? '--- SIMULACIÓN (usa --commit para aplicar) ---' : '--- APLICANDO CAMBIOS ---')

  const [metadata, products, draftIds] = await Promise.all([
    client.fetch(`*[_type == "translation.metadata"]{
      _id,
      "items": translations[]{ "lang": _key, "id": value._ref }
    }`),
    client.fetch(`*[_type == "product" && !(_id in path("drafts.**"))]{
      _id, name, language, countInStock, "hasStock": defined(stock)
    }`),
    client.fetch(`*[_type == "product" && _id in path("drafts.**")]._id`),
  ])

  const productById = new Map(products.map((p) => [p._id, p]))
  const drafts = new Set(draftIds)

  // Un grupo = todas las versiones de idioma de un mismo producto
  const groups = []
  const inGroup = new Set()

  for (const m of metadata) {
    const members = (m.items || [])
      .filter((i) => i.id && productById.has(i.id))
      .map((i) => ({ lang: i.lang, ...productById.get(i.id) }))
    if (members.length === 0) continue
    members.forEach((mem) => inGroup.add(mem._id))
    groups.push(members)
  }

  // Productos sin metadata de traducción: cada uno es su propio grupo
  for (const p of products) {
    if (!inGroup.has(p._id)) groups.push([{ lang: p.language, ...p }])
  }

  let created = 0
  let skipped = 0

  for (const members of groups) {
    if (members.every((m) => m.hasStock)) {
      skipped++
      continue
    }

    const source = members.find((m) => m.lang === SOURCE_LANG) || members[0]
    const counts = members.map((m) => m.countInStock ?? 0)
    if (new Set(counts).size > 1) {
      console.warn(
        `⚠ Stocks distintos en "${source.name}": ` +
        members.map((m) => `${m.lang}=${m.countInStock ?? 0}`).join(', ') +
        ` -> se usa ${source.lang}=${source.countInStock ?? 0}`
      )
    }

    const stockId = `stock-${source._id}`
    const ref = { _type: 'reference', _ref: stockId }

    console.log(
      `• ${source.name}: stock ${source.countInStock ?? 0} -> ${stockId} ` +
      `(enlaza ${members.map((m) => m.lang).join(', ')})`
    )

    if (!DRY_RUN) {
      const tx = client.transaction()
      tx.createIfNotExists({
        _id: stockId,
        _type: 'productStock',
        name: source.name,
        countInStock: source.countInStock ?? 0,
      })
      for (const m of members) {
        tx.patch(m._id, (p) => p.set({ stock: ref }))
        // Si el producto tiene un borrador, también hay que enlazarlo; si no,
        // al publicar ese borrador se perdería el campo `stock`.
        if (drafts.has(`drafts.${m._id}`)) {
          tx.patch(`drafts.${m._id}`, (p) => p.set({ stock: ref }))
        }
      }
      await tx.commit()
    }
    created++
  }

  console.log(`\nGrupos a migrar: ${created} | ya migrados: ${skipped}`)
  if (DRY_RUN) console.log('No se ha escrito nada. Repite con --commit para aplicar.')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})