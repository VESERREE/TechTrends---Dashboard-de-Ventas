// charts.js
// Carga y parsea data.csv, calcula KPIs y renderiza gráficos con Chart.js

function parseCSV(text) {
  const rows = [];
  let cur = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i+1];
    if (ch === '"') {
      if (inQuotes && next === '"') { 
        field += '"';
        i++; // saltar
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cur.push(field);
      field = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      // Soportar CRLF y LF
      if (field !== '' || cur.length > 0) {
        cur.push(field);
        rows.push(cur);
        cur = [];
        field = '';
      }
      // saltar cualquier \n adicional
      if (ch === '\r' && next === '\n') i++;
    } else {
      field += ch;
    }
  }
  if (field !== '' || cur.length > 0) {
    cur.push(field);
    rows.push(cur);
  }
  return rows;
}

// Convertir filas a objetos usando la cabecera
function csvToObjects(text) {
  const rows = parseCSV(text).filter(r => r.length > 0);
  if (rows.length === 0) return [];
  const header = rows[0].map(h => h.trim());
  const data = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    // evitar filas incompletas
    if (row.length !== header.length) continue;
    const obj = {};
    for (let j = 0; j < header.length; j++) {
      obj[header[j]] = row[j].trim();
    }
    data.push(obj);
  }
  return data;
}

// Configuración de moneda / conversión
// Si el CSV está en USD y quieres convertir a CLP, ajusta EXCHANGE_RATE.
// Si tus datos ya están en CLP, usa EXCHANGE_RATE = 1.
const EXCHANGE_RATE = 800; // 1 (unidad del CSV) => 800 CLP (Ajustar aqui según necesidad)

// Formateo de moneda a CLP (sin decimales)
function fmtCurrency(v){
  return new Intl.NumberFormat('es-CL', {style:'currency', currency:'CLP', maximumFractionDigits:0}).format(Math.round(v));
}

// Normaliza el nombre del método de pago para evitar duplicados
function normalizePaymentMethod(s){
  if (!s) return s;
  const key = String(s).trim().toLowerCase();
  if (key.includes('paypal')) return 'PayPal';
  if (key.includes('mercadopago')) return 'MercadoPago';
  if (key.includes('apple')) return 'Apple Pay';
  if (key.includes('transfer')) return 'Transferencia';
  if (key.includes('credit') || key.includes('card') || key.includes('tarjeta')) return 'Tarjeta';
  // fallback: capitalizar la primera letra de cada palabra
  return String(s).trim().split(/\s+/).map(w=>w.charAt(0).toUpperCase()+w.slice(1).toLowerCase()).join(' ');
}

// Main: cargar CSV, calcular KPIs y crear gráficos
// Variables globales para mantener instancias de Chart y datos originales
let ORIGINAL_DATA = [];
let CHARTS = {};

// Reinicia/destroy charts existentes
function destroyCharts(){
  Object.keys(CHARTS).forEach(k => { if (CHARTS[k]) { CHARTS[k].destroy(); CHARTS[k] = null; }});
}

// Filtrar datos según controles
function getFilters(){
  const from = document.getElementById('filter-from').value;
  const to = document.getElementById('filter-to').value;
  const category = document.getElementById('filter-category').value;
  const country = document.getElementById('filter-country').value;
  const payment = document.getElementById('filter-payment').value;
  const product = document.getElementById('filter-product').value.trim().toLowerCase();
  return {from,to,category,country,payment,product};
}

function applyFilters(data){
  const f = getFilters();
  return data.filter(d => {
    // fecha
    if (f.from){ const dtFrom = new Date(f.from); if (new Date(d.Fecha) < dtFrom) return false; }
    if (f.to){ const dtTo = new Date(f.to); const dd = new Date(d.Fecha); if (dd > dtTo) return false; }
    if (f.category && d.Categoria !== f.category) return false;
    if (f.country && d.Pais !== f.country) return false;
    if (f.payment && d.Metodo_Pago !== f.payment) return false;
    if (f.product){ if (!d.Nombre_Producto.toLowerCase().includes(f.product)) return false; }
    return true;
  });
}

// Render de KPIs y charts a partir de data filtrada
function renderAll(data){
  // KPIs
  const totalVentas = data.reduce((s,d)=>s + d.Total_Venta, 0);
  const cantidadTotal = data.reduce((s,d)=>s + d.Cantidad, 0);
  const numTrans = data.length;
  const ticketPromedio = numTrans ? (totalVentas / numTrans) : 0;
  document.getElementById('kpi-total-ventas').textContent = fmtCurrency(totalVentas);
  document.getElementById('kpi-cantidad').textContent = cantidadTotal.toLocaleString();
  document.getElementById('kpi-ticket').textContent = fmtCurrency(ticketPromedio);

  // Preparar agrupaciones
  const monthsMap = new Map();
  data.forEach(d => {
    const dt = new Date(d.Fecha);
    if (isNaN(dt)) return;
    const key = dt.getFullYear() + '-' + String(dt.getMonth()+1).padStart(2,'0');
    monthsMap.set(key, (monthsMap.get(key)||0) + d.Total_Venta);
  });
  const monthKeys = Array.from(monthsMap.keys()).sort();
  const monthLabels = monthKeys.map(k => {const [y,m]=k.split('-'); return new Date(Number(y),Number(m)-1,1).toLocaleString('es-ES',{month:'short',year:'numeric'});});
  const monthValues = monthKeys.map(k=>monthsMap.get(k));

  const prodMap = new Map(); data.forEach(d => prodMap.set(d.Nombre_Producto, (prodMap.get(d.Nombre_Producto)||0) + d.Total_Venta));
  const topProducts = Array.from(prodMap.entries()).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const topLabels = topProducts.map(p=>p[0]); const topValues = topProducts.map(p=>p[1]);

  const payMap = new Map(); data.forEach(d => payMap.set(d.Metodo_Pago, (payMap.get(d.Metodo_Pago)||0)+1));
  const payLabels = Array.from(payMap.keys()); const payValues = Array.from(payMap.values());

  const countryMap = new Map(); data.forEach(d => countryMap.set(d.Pais, (countryMap.get(d.Pais)||0) + d.Total_Venta));
  const countryEntries = Array.from(countryMap.entries()).sort((a,b)=>b[1]-a[1]);
  const countryLabels = countryEntries.map(c=>c[0]); const countryValues = countryEntries.map(c=>c[1]);

  // Colores
  const purple = 'rgba(123,46,255,0.85)';
  const blue = 'rgba(46,163,255,0.85)';

  // Destroy previous
  destroyCharts();

  // Charts
  const ctxMonths = document.getElementById('chart-sales-months').getContext('2d');
  CHARTS.months = new Chart(ctxMonths, {type:'line',data:{labels:monthLabels,datasets:[{label:'Ingresos',data:monthValues,borderColor:purple,backgroundColor:'rgba(123,46,255,0.12)',tension:0.2,fill:true,pointRadius:4} ]},options:{responsive:true,plugins:{legend:{display:false}, tooltip:{mode:'index'}}}});

  const ctxTop = document.getElementById('chart-top-products').getContext('2d');
  CHARTS.top = new Chart(ctxTop, {type:'bar',data:{labels:topLabels,datasets:[{label:'Ingresos',data:topValues,backgroundColor:topValues.map((_,i)=>i%2?purple:blue),borderRadius:6}]},options:{responsive:true,plugins:{legend:{display:false}, tooltip:{callbacks:{label:ctx=>fmtCurrency(ctx.parsed.y)}}}}});

  // Gráfico barras horizontales
  const ctxPay = document.getElementById('chart-payment-methods').getContext('2d');
  CHARTS.pay = new Chart(ctxPay, {
    type: 'bar',
    data: {
      labels: payLabels,
      datasets: [{
        label: 'Transacciones',
        data: payValues,
        backgroundColor: payValues.map((_,i)=> i % 2 ? blue : purple),
        borderRadius: 6
      }]
    },
    options: {
      indexAxis: 'y', // barras horizontales
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.x} transacciones`
          }
        }
      },
      scales: {
        x: { beginAtZero: true },
        y: { ticks: { autoSkip: false } }
      }
    }
  });

  const ctxCountry = document.getElementById('chart-sales-country').getContext('2d');
  CHARTS.country = new Chart(ctxCountry, {type:'bar',data:{labels:countryLabels,datasets:[{label:'Ingresos',data:countryValues,backgroundColor:countryValues.map((_,i)=>i%2?blue:purple),borderRadius:6}]},options:{responsive:true,plugins:{legend:{display:false}, tooltip:{callbacks:{label:ctx=>fmtCurrency(ctx.parsed.y)}}}}});
}

// Rellena selects con valores únicos encontrados en el dataset
function populateFilters(data){
  const categories = Array.from(new Set(data.map(d=>d.Categoria))).sort();
  const countries = Array.from(new Set(data.map(d=>d.Pais))).sort();
  const payments = Array.from(new Set(data.map(d=>d.Metodo_Pago))).sort();
  const catSel = document.getElementById('filter-category'); categories.forEach(c=>{const opt=document.createElement('option');opt.value=c;opt.textContent=c;catSel.appendChild(opt)});
  const countrySel = document.getElementById('filter-country'); countries.forEach(c=>{const opt=document.createElement('option');opt.value=c;opt.textContent=c;countrySel.appendChild(opt)});
  const paySel = document.getElementById('filter-payment'); payments.forEach(p=>{const opt=document.createElement('option');opt.value=p;opt.textContent=p;paySel.appendChild(opt)});
}

// Hook UI
function wireUI(){
  document.getElementById('btn-apply').addEventListener('click', ()=>{ const filtered = applyFilters(ORIGINAL_DATA); renderAll(filtered); });
  document.getElementById('btn-reset').addEventListener('click', ()=>{
    document.getElementById('filter-from').value=''; document.getElementById('filter-to').value=''; document.getElementById('filter-category').value=''; document.getElementById('filter-country').value=''; document.getElementById('filter-payment').value=''; document.getElementById('filter-product').value='';
    renderAll(ORIGINAL_DATA);
  });
  let timer=null; const search = document.getElementById('filter-product'); search.addEventListener('input', ()=>{ clearTimeout(timer); timer=setTimeout(()=>{ const filtered = applyFilters(ORIGINAL_DATA); renderAll(filtered); }, 400)});
}

// Manejo de carga de CSV via input o drag & drop
function handleCSVText(text){
  try{
    const rows = csvToObjects(text);
    ORIGINAL_DATA = rows.map(r => ({
      ID_Transaccion: r.ID_Transaccion,
      Fecha: r.Fecha,
      ID_Producto: r.ID_Producto,
      Nombre_Producto: r.Nombre_Producto,
      Categoria: r.Categoria,
      Cantidad: parseInt(r.Cantidad,10) || 0,
      Precio_Unitario: (parseFloat(r.Precio_Unitario) || 0) * EXCHANGE_RATE,
      Total_Venta: (parseFloat(r.Total_Venta) || 0) * EXCHANGE_RATE,
      Pais: r.Pais,
      Metodo_Pago: normalizePaymentMethod(r.Metodo_Pago)
    }));
    // repoblar filtros y render
    // limpiar selects existentes (dejar la opción por defecto)
    ['filter-category','filter-country','filter-payment'].forEach(id=>{
      const sel = document.getElementById(id); while(sel && sel.options.length>1) sel.remove(1);
    });
    populateFilters(ORIGINAL_DATA);
    renderAll(ORIGINAL_DATA);
    // feedback (simple)
    console.info('CSV cargado y procesado, filas:', ORIGINAL_DATA.length);
  }catch(e){
    console.error('Error parseando CSV:', e);
    alert('Error cargando CSV: '+ e.message);
  }
}

function wireFileUpload(){
  const input = document.getElementById('upload-csv');
  const container = document.querySelector('.file-upload');
  if (!input) return;
  input.addEventListener('change', (ev)=>{
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => handleCSVText(reader.result);
    reader.readAsText(file, 'utf-8');
  });

  // Drag & drop
  container.addEventListener('dragover', (e)=>{ e.preventDefault(); container.classList.add('dragover'); });
  container.addEventListener('dragleave', (e)=>{ e.preventDefault(); container.classList.remove('dragover'); });
  container.addEventListener('drop', (e)=>{
    e.preventDefault(); container.classList.remove('dragover');
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => handleCSVText(reader.result);
    reader.readAsText(file, 'utf-8');
  });
}

// Main actualizado: carga, transforma, popula filtros y render inicial
async function main(){
  try{
    const res = await fetch('data.csv');
    if (!res.ok) throw new Error('No se pudo cargar data.csv — servir desde un servidor local');
    const text = await res.text();
    const rows = csvToObjects(text);
    // Transformar y convertir moneda a CLP si EXCHANGE_RATE != 1
    ORIGINAL_DATA = rows.map(r => ({
      ID_Transaccion: r.ID_Transaccion,
      Fecha: r.Fecha,
      ID_Producto: r.ID_Producto,
      Nombre_Producto: r.Nombre_Producto,
      Categoria: r.Categoria,
      Cantidad: parseInt(r.Cantidad,10) || 0,
      // Convertir precios y totales aplicando EXCHANGE_RATE
      Precio_Unitario: (parseFloat(r.Precio_Unitario) || 0) * EXCHANGE_RATE,
      Total_Venta: (parseFloat(r.Total_Venta) || 0) * EXCHANGE_RATE,
      Pais: r.Pais,
      Metodo_Pago: normalizePaymentMethod(r.Metodo_Pago)
    }));

    populateFilters(ORIGINAL_DATA);
    wireUI();
      wireFileUpload();
    renderAll(ORIGINAL_DATA);

  }catch(err){
    console.error(err);
    const container = document.querySelector('.container');
    const msg = document.createElement('div');
    msg.style.padding='12px';
    msg.style.background='rgba(255,0,0,0.06)';
    msg.style.border='1px solid rgba(255,0,0,0.12)';
    msg.textContent = 'Error cargando datos: ' + err.message + '. Asegúrate de servir el proyecto desde un servidor local.';
    container.prepend(msg);
  }
}

// Ejecutar main al cargar
document.addEventListener('DOMContentLoaded', main);