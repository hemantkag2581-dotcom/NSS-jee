const encoder = new TextEncoder()

function xmlEscape(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function zipStore(files) {
  const localParts = []
  const centralParts = []
  let localOffset = 0
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name)
    const data = encoder.encode(content)
    const crc = crc32(data)
    const localHeader = new Uint8Array(30 + nameBytes.length)
    const local = new DataView(localHeader.buffer)
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0, true)
    local.setUint16(8, 0, true); local.setUint16(10, 0, true); local.setUint16(12, 0, true)
    local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true)
    local.setUint16(26, nameBytes.length, true); local.setUint16(28, 0, true); localHeader.set(nameBytes, 30)
    localParts.push(localHeader, data)

    const centralHeader = new Uint8Array(46 + nameBytes.length)
    const central = new DataView(centralHeader.buffer)
    central.setUint32(0, 0x02014b50, true); central.setUint16(4, 20, true); central.setUint16(6, 20, true)
    central.setUint16(8, 0, true); central.setUint16(10, 0, true); central.setUint16(12, 0, true); central.setUint16(14, 0, true)
    central.setUint32(16, crc, true); central.setUint32(20, data.length, true); central.setUint32(24, data.length, true)
    central.setUint16(28, nameBytes.length, true); central.setUint16(30, 0, true); central.setUint16(32, 0, true)
    central.setUint16(34, 0, true); central.setUint16(36, 0, true); central.setUint32(38, 0, true); central.setUint32(42, localOffset, true)
    centralHeader.set(nameBytes, 46); centralParts.push(centralHeader)
    localOffset += localHeader.length + data.length
  }
  const centralSize = centralParts.reduce((size, part) => size + part.length, 0)
  const end = new Uint8Array(22)
  const endView = new DataView(end.buffer)
  endView.setUint32(0, 0x06054b50, true); endView.setUint16(4, 0, true); endView.setUint16(6, 0, true)
  endView.setUint16(8, centralParts.length, true); endView.setUint16(10, centralParts.length, true)
  endView.setUint32(12, centralSize, true); endView.setUint32(16, localOffset, true); endView.setUint16(20, 0, true)
  return new Blob([...localParts, ...centralParts, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

export function downloadXlsx(filename, rows, sheetName = 'NSS JEE Data') {
  const safeSheet = [...String(sheetName).slice(0, 31)].map((character) => '\\/*?:[]'.includes(character) ? ' ' : character).join('')
  const columnName = (number) => { let result = ''; for (let n = number + 1; n; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + ((n - 1) % 26)) + result; return result }
  const sheetRows = rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, columnIndex) => {
    const reference = `${columnName(columnIndex)}${rowIndex + 1}`
    if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${reference}"><v>${value}</v></c>`
    return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`
  }).join('')}</row>`).join('')
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlEscape(safeSheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`,
  }
  const url = URL.createObjectURL(zipStore(files))
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function readXlsx(file) {
  if (file.size > 10 * 1024 * 1024) throw new Error('Excel file must be smaller than 10 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const view = new DataView(bytes.buffer)
  const decoder = new TextDecoder()
  let endOffset = -1
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65558); offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) { endOffset = offset; break }
  }
  if (endOffset < 0) throw new Error('This is not a valid .xlsx workbook.')
  const entriesCount = view.getUint16(endOffset + 10, true)
  const centralOffset = view.getUint32(endOffset + 16, true)
  const files = new Map()
  let cursor = centralOffset
  let totalUncompressed = 0
  for (let index = 0; index < entriesCount; index += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) throw new Error('The Excel workbook ZIP structure is invalid.')
    const method = view.getUint16(cursor + 10, true)
    const compressedSize = view.getUint32(cursor + 20, true)
    const uncompressedSize = view.getUint32(cursor + 24, true)
    const nameLength = view.getUint16(cursor + 28, true)
    const extraLength = view.getUint16(cursor + 30, true)
    const commentLength = view.getUint16(cursor + 32, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const name = decoder.decode(bytes.slice(cursor + 46, cursor + 46 + nameLength))
    totalUncompressed += uncompressedSize
    if (totalUncompressed > 40 * 1024 * 1024) throw new Error('Excel workbook expands beyond the 40 MB import limit.')
    if (['xl/workbook.xml','xl/_rels/workbook.xml.rels','xl/sharedStrings.xml'].includes(name) || name.startsWith('xl/worksheets/sheet')) {
      const localNameLength = view.getUint16(localOffset + 26, true)
      const localExtraLength = view.getUint16(localOffset + 28, true)
      const dataStart = localOffset + 30 + localNameLength + localExtraLength
      const compressed = bytes.slice(dataStart, dataStart + compressedSize)
      let content
      if (method === 0) content = compressed
      else if (method === 8 && typeof DecompressionStream !== 'undefined') content = new Uint8Array(await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
      else throw new Error('This Excel workbook uses an unsupported compression method.')
      if (content.length !== uncompressedSize) throw new Error(`Could not safely read ${name} from the Excel workbook.`)
      files.set(name, decoder.decode(content))
    }
    cursor += 46 + nameLength + extraLength + commentLength
  }
  const parseXml = (name) => {
    const text = files.get(name)
    if (!text) return null
    const xml = new DOMParser().parseFromString(text, 'application/xml')
    if (xml.querySelector('parsererror')) throw new Error(`Could not parse ${name} in the Excel workbook.`)
    return xml
  }
  const workbook = parseXml('xl/workbook.xml')
  const sheet = workbook?.getElementsByTagNameNS('*','sheet')[0]
  if (!sheet) throw new Error('The Excel workbook does not contain a worksheet.')
  const relationshipId = sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')
  const relationships = parseXml('xl/_rels/workbook.xml.rels')
  const relation = [...(relationships?.getElementsByTagNameNS('*','Relationship') || [])].find((item) => item.getAttribute('Id') === relationshipId)
  if (!relation) throw new Error('Could not find the first worksheet in this Excel workbook.')
  let sheetPath = relation.getAttribute('Target')
  sheetPath = sheetPath.startsWith('/') ? sheetPath.slice(1) : sheetPath.startsWith('xl/') ? sheetPath : `xl/${sheetPath}`
  const worksheet = parseXml(sheetPath)
  if (!worksheet) throw new Error('The first worksheet is missing from this Excel workbook.')
  const sharedXml = parseXml('xl/sharedStrings.xml')
  const sharedStrings = [...(sharedXml?.getElementsByTagNameNS('*','si') || [])].map((item) => [...item.getElementsByTagNameNS('*','t')].map((textNode) => textNode.textContent || '').join(''))
  const columnIndex = (reference) => { let value = 0; for (const letter of reference.match(/^[A-Z]+/i)?.[0] || '') value = value * 26 + letter.toUpperCase().charCodeAt(0) - 64; return value - 1 }
  return [...worksheet.getElementsByTagNameNS('*','row')].map((row) => {
    const values = []
    for (const cell of row.getElementsByTagNameNS('*','c')) {
      const column = columnIndex(cell.getAttribute('r'))
      const type = cell.getAttribute('t')
      const valueNode = cell.getElementsByTagNameNS('*','v')[0]
      let value = type === 'inlineStr'
        ? [...cell.getElementsByTagNameNS('*','t')].map((textNode) => textNode.textContent || '').join('')
        : valueNode?.textContent || ''
      if (type === 's') value = sharedStrings[Number(value)] ?? ''
      values[column] = value
    }
    return values.map((value) => value ?? '')
  })
}
