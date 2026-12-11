/**
 * ============================================================================
 * XICOSOFT FISCAL PRO - FRONTEND CONTROLLER (app.js)
 * Conectado a Google Apps Script REST API + Lector Híbrido Excel CONTPAQi
 * ============================================================================
 */

const API_URL = 'https://script.google.com/macros/s/AKfycbwPJwO88N6J6Rthw7Qk5gXZPLuy8Xq7dLdmxKGgqMgG3h0nX7_xJFIN6daKPO5onjWJXg/exec';

const STATE = {
  auth: null,
  usuario: null,
  empresas: [],
  historial: { declaraciones: [], isn: [] },
  origenDatos: 'MANUAL'
};

const MESES = ['', 'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

// ==================== UTILIDADES UI ====================
function showLoader(text = 'Procesando...') {
  document.getElementById('loader-text').textContent = text;
  document.getElementById('loader').classList.remove('hidden');
  document.getElementById('loader').classList.add('flex');
}

function hideLoader() {
  document.getElementById('loader').classList.add('hidden');
  document.getElementById('loader').classList.remove('flex');
}

function showToast(msg, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `fixed bottom-5 right-5 z-50 max-w-md rounded-xl px-5 py-3.5 text-sm font-semibold shadow-2xl no-print ${
    isError ? 'bg-red-500 text-white' : 'bg-emerald-500 text-slate-950'
  }`;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 4000);
}

function fmtMoney(val) {
  const n = parseFloat(val) || 0;
  return n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
}

// ==================== COMUNICACIÓN API ====================
async function callApi(action, payload = {}) {
  showLoader('Conectando con XICOSOFT Fiscal...');
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action,
        auth: STATE.auth,
        payload
      })
    });
    const json = await res.json();
    if (json.status !== 'success') {
      throw new Error(json.message || 'Error en la operación.');
    }
    return json.data;
  } finally {
    hideLoader();
  }
}

// ==================== LOGIN Y ARRANQUE ====================
document.getElementById('form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const pin = document.getElementById('login-pin').value.trim();

  try {
    const data = await callApi('login', { email, pin });
    STATE.auth = { email, pin };
    STATE.usuario = data.usuario;
    STATE.empresas = data.empresas || [];

    document.getElementById('user-badge').textContent = `${STATE.usuario.Nombre} (${STATE.usuario.Rol})`;
    document.getElementById('view-login').classList.add('hidden');
    document.getElementById('view-app').classList.remove('hidden');

    renderEmpresasSelect();
    renderEmpresasTable();
    await loadHistorialActual();
    showToast(`Bienvenido, ${STATE.usuario.Nombre}`);
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('btn-logout').addEventListener('click', () => {
  STATE.auth = null;
  document.getElementById('view-app').classList.add('hidden');
  document.getElementById('view-login').classList.remove('hidden');
  document.getElementById('login-pin').value = '';
});

// ==================== NAVEGACIÓN TABS ====================
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.remove('hidden');
    if (btn.dataset.tab === 'tab-resumen') renderResumenCliente();
  });
});

// ==================== CONTEXTO EMPRESA / PERIODO ====================
function getEmpresaActiva() {
  const id = document.getElementById('ctx-empresa').value;
  return STATE.empresas.find(e => String(e.Empresa_ID) === String(id)) || null;
}

function renderEmpresasSelect() {
  const sel = document.getElementById('ctx-empresa');
  if (STATE.empresas.length === 0) {
    sel.innerHTML = '<option value="">-- AGREGA TU PRIMERA EMPRESA --</option>';
  } else {
    sel.innerHTML = STATE.empresas
      .map(e => `<option value="${e.Empresa_ID}">${e.Razon_Social} (${e.Regimen_Clave})</option>`)
      .join('');
  }
  updateRegimenBanner();
}

function updateRegimenBanner() {
  const emp = getEmpresaActiva();
  if (!emp) {
    document.getElementById('badge-regimen').textContent = 'SIN EMPRESA';
    document.getElementById('badge-rfc').textContent = 'Ve a la pestaña Empresas / Clientes para dar de alta tu primer cliente.';
    document.getElementById('badge-extras').textContent = '';
    return;
  }
  document.getElementById('badge-regimen').textContent = emp.Regimen_Nombre;
  document.getElementById('badge-rfc').textContent = `RFC: ${emp.RFC}`;
  document.getElementById('badge-extras').textContent = `CU: ${emp.Coeficiente_Utilidad || 0} | Frontera: ${emp.Zona_Fronteriza} | Emp: ${emp.Num_Empleados_Base || 0}`;
  document.getElementById('isn-empleados').value = emp.Num_Empleados_Base || 1;
}

['ctx-empresa', 'ctx-ejercicio', 'ctx-mes'].forEach(id => {
  document.getElementById(id).addEventListener('change', async () => {
    updateRegimenBanner();
    await loadHistorialActual();
  });
});

async function loadHistorialActual() {
  const emp = getEmpresaActiva();
  if (!emp) return;
  const ejercicio = document.getElementById('ctx-ejercicio').value;
  try {
    STATE.historial = await callApi('getHistorial', { Empresa_ID: emp.Empresa_ID, Ejercicio: ejercicio });
    precargarMesEnFormularios();
    renderResumenCliente();
  } catch (err) {
    showToast(err.message, true);
  }
}

function precargarMesEnFormularios() {
  const mes = parseInt(document.getElementById('ctx-mes').value, 10);
  const dec = (STATE.historial.declaraciones || []).find(d => parseInt(d.Mes, 10) === mes);
  const isn = (STATE.historial.isn || []).find(i => parseInt(i.Mes, 10) === mes);

  document.getElementById('dec-ing16').value = dec ? dec.Ingresos_16 : 0;
  document.getElementById('dec-ing8').value = dec ? dec.Ingresos_8 : 0;
  document.getElementById('dec-ing0').value = dec ? dec.Ingresos_0 : 0;
  document.getElementById('dec-ingEx').value = dec ? dec.Ingresos_Exentos : 0;
  document.getElementById('dec-otrosIng').value = dec ? dec.Otros_Ingresos : 0;
  document.getElementById('dec-ded16').value = dec ? dec.Deducciones_16 : 0;
  document.getElementById('dec-ded8').value = dec ? dec.Deducciones_8 : 0;
  document.getElementById('dec-ded0').value = dec ? dec.Deducciones_0 : 0;
  document.getElementById('dec-gastosNoIva').value = dec ? dec.Gastos_No_Afectos_IVA : 0;
  document.getElementById('dec-isrRetCli').value = dec ? dec.ISR_Retenido_Clientes : 0;
  document.getElementById('dec-ivaRetCli').value = dec ? dec.IVA_Retenido_Clientes : 0;
  document.getElementById('dec-retSueldos').value = dec ? dec.Ret_ISR_Sueldos : 0;
  document.getElementById('dec-retAsim').value = dec ? dec.Ret_ISR_Asimilados : 0;
  document.getElementById('dec-retHon10').value = dec ? dec.Ret_ISR_Honorarios_10 : 0;
  document.getElementById('dec-retIvaTerc').value = dec ? dec.Ret_IVA_Terceros : 0;
  document.getElementById('dec-perdidas').value = dec ? dec.Perdidas_Fiscales_Aplicadas : 0;
  document.getElementById('dec-notas').value = dec ? dec.Notas_Cliente : '';

  if (dec) {
    renderResultadoCalculo(dec);
  } else {
    document.getElementById('resultado-calculo').classList.add('hidden');
  }

  if (isn) {
    document.getElementById('isn-empleados').value = isn.Num_Empleados;
    document.getElementById('isn-pagadas').value = isn.Remuneraciones_Pagadas;
    document.getElementById('isn-exentas').value = isn.Remuneraciones_Exentas;
    renderResultadoISN(isn);
  }
}

// ==================== IMPORTADOR HÍBRIDO EXCEL/CSV CONTPAQi ====================
document.getElementById('file-contpaqi').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const data = new Uint8Array(evt.target.result);
      const wb = XLSX.read(data, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });

      let ing16 = 0, ing8 = 0, ded16 = 0, ded8 = 0, nomina = 0;

      // Escaneo inteligente de etiquetas comunes en reportes de CONTPAQi / Cédulas
      rows.forEach(r => {
        const label = String(r[0] || r[1] || r[2] || '').toUpperCase();
        const nums = r.filter(c => typeof c === 'number' && !isNaN(c));
        const val = nums.length > 0 ? nums[nums.length - 1] : 0;

        if (label.includes('INGRESOS 16') || label.includes('VENTAS 16')) ing16 += val;
        else if (label.includes('INGRESOS 8') || label.includes('VENTAS 8')) ing8 += val;
        else if (label.includes('DEDUCCIONES 16') || label.includes('COMPRAS 16') || label.includes('GASTOS 16')) ded16 += val;
        else if (label.includes('DEDUCCIONES 8') || label.includes('GASTOS 8')) ded8 += val;
        else if (label.includes('REMUNERACIONES PAGADAS') || label.includes('SUELDOS Y SALARIOS')) nomina += val;
      });

      if (ing16) document.getElementById('dec-ing16').value = ing16.toFixed(2);
      if (ing8) document.getElementById('dec-ing8').value = ing8.toFixed(2);
      if (ded16) document.getElementById('dec-ded16').value = ded16.toFixed(2);
      if (ded8) document.getElementById('dec-ded8').value = ded8.toFixed(2);
      if (nomina) document.getElementById('isn-pagadas').value = nomina.toFixed(2);

      STATE.origenDatos = 'HIBRIDO_CONTPAQI';
      showToast('Archivo leído correctamente. Revisa o ajusta los montos antes de calcular.');
    } catch (err) {
      showToast('No se pudo leer el archivo Excel/CSV: ' + err.message, true);
    }
    e.target.value = '';
  };
  reader.readAsArrayBuffer(file);
});

// ==================== CALCULAR DECLARACIÓN ====================
document.getElementById('form-declaracion').addEventListener('submit', async (e) => {
  e.preventDefault();
  const emp = getEmpresaActiva();
  if (!emp) return showToast('Primero selecciona o crea una empresa.', true);

  const payload = {
    Empresa_ID: emp.Empresa_ID,
    Ejercicio: document.getElementById('ctx-ejercicio').value,
    Mes: document.getElementById('ctx-mes').value,
    Regimen_Clave: emp.Regimen_Clave,
    Ingresos_16: document.getElementById('dec-ing16').value,
    Ingresos_8: document.getElementById('dec-ing8').value,
    Ingresos_0: document.getElementById('dec-ing0').value,
    Ingresos_Exentos: document.getElementById('dec-ingEx').value,
    Otros_Ingresos: document.getElementById('dec-otrosIng').value,
    Deducciones_16: document.getElementById('dec-ded16').value,
    Deducciones_8: document.getElementById('dec-ded8').value,
    Deducciones_0: document.getElementById('dec-ded0').value,
    Gastos_No_Afectos_IVA: document.getElementById('dec-gastosNoIva').value,
    Pagos_Provisionales_Ant: document.getElementById('dec-pagosProvAnt').value,
    IVA_Favor_Mes_Anterior: document.getElementById('dec-ivaFavorAnt').value,
    ISR_Retenido_Clientes: document.getElementById('dec-isrRetCli').value,
    IVA_Retenido_Clientes: document.getElementById('dec-ivaRetCli').value,
    Ret_ISR_Sueldos: document.getElementById('dec-retSueldos').value,
    Ret_ISR_Asimilados: document.getElementById('dec-retAsim').value,
    Ret_ISR_Honorarios_10: document.getElementById('dec-retHon10').value,
    Ret_IVA_Terceros: document.getElementById('dec-retIvaTerc').value,
    Perdidas_Fiscales_Aplicadas: document.getElementById('dec-perdidas').value,
    Notas_Cliente: document.getElementById('dec-notas').value,
    Origen_Datos: STATE.origenDatos
  };

  try {
    const res = await callApi('calcularDeclaracion', payload);
    renderResultadoCalculo(res.declaracion);
    await loadHistorialActual();
    showToast('Cálculo fiscal guardado correctamente.');
  } catch (err) {
    showToast(err.message, true);
  }
});

function renderResultadoCalculo(dec) {
  document.getElementById('resultado-calculo').classList.remove('hidden');
  document.getElementById('res-isr').textContent = fmtMoney(dec.ISR_A_Pagar);
  document.getElementById('res-iva').textContent = fmtMoney(dec.IVA_A_Pagar);
  document.getElementById('res-iva-favor').textContent = dec.IVA_Saldo_Favor > 0 ? `Saldo a favor: ${fmtMoney(dec.IVA_Saldo_Favor)}` : '';
  document.getElementById('res-ret').textContent = fmtMoney(dec.Total_Retenciones);
  document.getElementById('res-isn').textContent = fmtMoney(dec.ISN_A_Pagar);
  document.getElementById('res-total').textContent = fmtMoney(dec.Gran_Total_Pagar);
}

// ==================== CALCULAR ISN CHIHUAHUA ====================
document.getElementById('form-isn').addEventListener('submit', async (e) => {
  e.preventDefault();
  const emp = getEmpresaActiva();
  if (!emp) return showToast('Primero selecciona o crea una empresa.', true);

  const payload = {
    Empresa_ID: emp.Empresa_ID,
    Ejercicio: document.getElementById('ctx-ejercicio').value,
    Mes: document.getElementById('ctx-mes').value,
    Num_Empleados: document.getElementById('isn-empleados').value,
    Remuneraciones_Pagadas: document.getElementById('isn-pagadas').value,
    Remuneraciones_Exentas: document.getElementById('isn-exentas').value,
    Tasa_Recargos: document.getElementById('isn-recargos').value
  };

  try {
    const res = await callApi('calcularISN', payload);
    renderResultadoISN(res);
    await loadHistorialActual();
    showToast('ISN Chihuahua calculado y guardado.');
  } catch (err) {
    showToast(err.message, true);
  }
});

function renderResultadoISN(isn) {
  document.getElementById('isn-out-base').textContent = fmtMoney(isn.Base_Gravable);
  document.getElementById('isn-out-causado').textContent = fmtMoney(isn.Impuesto_Causado);
  document.getElementById('isn-out-univ').textContent = fmtMoney(isn.Impuesto_Universitario);
  document.getElementById('isn-out-ex10').textContent = fmtMoney(isn.Contribucion_Extra_10);
  document.getElementById('isn-out-ex5').textContent = fmtMoney(isn.Contribucion_Extra_5);
  document.getElementById('isn-out-est').textContent = '-' + fmtMoney(isn.Monto_Estimulo);
  document.getElementById('isn-out-total').textContent = fmtMoney(isn.Total_ISN_Pagar);
}

// ==================== RESUMEN AL CLIENTE ====================
document.getElementById('btn-refresh-resumen').addEventListener('click', loadHistorialActual);

function renderResumenCliente() {
  const emp = getEmpresaActiva();
  if (!emp) return;
  const mes = parseInt(document.getElementById('ctx-mes').value, 10);
  const ejercicio = document.getElementById('ctx-ejercicio').value;

  const dec = (STATE.historial.declaraciones || []).find(d => parseInt(d.Mes, 10) === mes);
  const isn = (STATE.historial.isn || []).find(i => parseInt(i.Mes, 10) === mes);

  document.getElementById('rep-empresa').textContent = emp.Razon_Social;
  document.getElementById('rep-rfc-regimen').textContent = `RFC: ${emp.RFC} | ${emp.Regimen_Nombre}`;
  document.getElementById('rep-periodo').textContent = `${MESES[mes]} ${ejercicio}`;

  const isrVal = dec ? Number(dec.ISR_A_Pagar) : 0;
  const ivaVal = dec ? Number(dec.IVA_A_Pagar) : 0;
  const retVal = dec ? Number(dec.Total_Retenciones) : 0;
  const ivaFav = dec ? Number(dec.IVA_Saldo_Favor) : 0;
  const isnVal = isn ? Number(isn.Total_ISN_Pagar) : (dec ? Number(dec.ISN_A_Pagar) : 0);

  document.getElementById('rep-isr').textContent = fmtMoney(isrVal);
  document.getElementById('rep-iva').textContent = fmtMoney(ivaVal);
  document.getElementById('rep-ret').textContent = fmtMoney(retVal);
  document.getElementById('rep-iva-fav').textContent = fmtMoney(ivaFav);
  document.getElementById('rep-isn').textContent = fmtMoney(isnVal);
  document.getElementById('rep-gran-total').textContent = fmtMoney(isrVal + ivaVal + retVal + isnVal);
  document.getElementById('rep-notas').textContent = (dec && dec.Notas_Cliente)
    ? dec.Notas_Cliente
    : 'Cálculo determinado con base en los ingresos, deducciones y nómina del periodo.';
}

// ==================== CRUD EMPRESAS ====================
document.getElementById('form-empresa').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    Empresa_ID: document.getElementById('emp-id').value,
    Razon_Social: document.getElementById('emp-razon').value.toUpperCase(),
    RFC: document.getElementById('emp-rfc').value.toUpperCase(),
    Regimen_Clave: document.getElementById('emp-regimen').value,
    Coeficiente_Utilidad: document.getElementById('emp-cu').value,
    Num_Empleados_Base: document.getElementById('emp-empleados').value,
    Zona_Fronteriza: document.getElementById('emp-frontera').checked ? 'SI' : 'NO',
    Aplica_Deduccion_Ciega: document.getElementById('emp-ciega').checked ? 'SI' : 'NO'
  };

  try {
    await callApi('saveEmpresa', payload);
    const boot = await callApi('getBootstrapData');
    STATE.empresas = boot.empresas || [];
    renderEmpresasSelect();
    renderEmpresasTable();
    document.getElementById('form-empresa').reset();
    document.getElementById('emp-id').value = '';
    showToast('Cliente guardado correctamente.');
  } catch (err) {
    showToast(err.message, true);
  }
});

function renderEmpresasTable() {
  const tbody = document.getElementById('tbody-empresas');
  if (STATE.empresas.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="py-4 text-center text-slate-400">No hay clientes registrados aún.</td></tr>';
    return;
  }
  tbody.innerHTML = STATE.empresas.map(e => `
    <tr class="hover:bg-slate-800/40">
      <td class="py-2.5 font-semibold">${e.Razon_Social}</td>
      <td class="py-2.5 text-slate-300">${e.RFC}</td>
      <td class="py-2.5 text-sky-300">${e.Regimen_Clave}</td>
      <td class="py-2.5">${e.Coeficiente_Utilidad || 0}</td>
      <td class="py-2.5">
        <button onclick="editarEmpresa('${e.Empresa_ID}')" class="px-2.5 py-1 rounded bg-slate-700 hover:bg-sky-500 hover:text-slate-950 font-semibold transition">Editar</button>
      </td>
    </tr>
  `).join('');
}

window.editarEmpresa = function(id) {
  const e = STATE.empresas.find(x => String(x.Empresa_ID) === String(id));
  if (!e) return;
  document.getElementById('emp-id').value = e.Empresa_ID;
  document.getElementById('emp-razon').value = e.Razon_Social;
  document.getElementById('emp-rfc').value = e.RFC;
  document.getElementById('emp-regimen').value = e.Regimen_Clave;
  document.getElementById('emp-cu').value = e.Coeficiente_Utilidad || 0;
  document.getElementById('emp-empleados').value = e.Num_Empleados_Base || 0;
  document.getElementById('emp-frontera').checked = String(e.Zona_Fronteriza).toUpperCase() === 'SI';
  document.getElementById('emp-ciega').checked = String(e.Aplica_Deduccion_Ciega).toUpperCase() === 'SI';
};
