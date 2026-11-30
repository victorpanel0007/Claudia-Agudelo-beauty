'use client'

import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  Clock, Plus, Edit, Save, X, CheckCircle, XCircle, User, Send,
  RefreshCw, Wifi, WifiOff, Trash2, Coffee, CalendarX, ChevronLeft,
  ChevronRight, Calendar, Star, AlertCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { Modal } from '@/components/ui/Modal'

// ── Tipos ────────────────────────────────────────────────────────────────────
interface Especialista {
  id: string
  nombre: string
  activo: boolean
  especialidades: string[]
  horario_inicio: string
  horario_fin: string
  dias_laborales: number[]
  whatsapp?: string
  notificaciones?: boolean
}

interface FormState {
  nombre: string
  horario_inicio: string
  horario_fin: string
  activo: boolean
  whatsapp: string
  notificaciones: boolean
  email: string
  password: string
}

interface Descanso {
  id?: string
  hora_inicio: string
  hora_fin: string
}

interface DiaBloqueado {
  id?: string
  fecha: string
  motivo?: string
}

interface HorarioDia {
  dia_semana: number
  hora_inicio: string
  hora_fin: string
  activo: boolean
}

interface FechaEspecial {
  id?: string
  fecha: string
  trabaja: boolean
  hora_inicio?: string
  hora_fin?: string
  nota?: string
}

// ── Constantes ───────────────────────────────────────────────────────────────
const DIAS = [
  { num: 0, label: 'Domingo',    short: 'D' },
  { num: 1, label: 'Lunes',      short: 'L' },
  { num: 2, label: 'Martes',     short: 'M' },
  { num: 3, label: 'Miércoles',  short: 'X' },
  { num: 4, label: 'Jueves',     short: 'J' },
  { num: 5, label: 'Viernes',    short: 'V' },
  { num: 6, label: 'Sábado',     short: 'S' },
]

// Genera opciones de tiempo de 5:00 AM a 11:00 PM en pasos de 30 min
const TIME_OPTIONS = Array.from({ length: 37 }, (_, i) => {
  const totalMins = 300 + i * 30
  const h = Math.floor(totalMins / 60).toString().padStart(2, '0')
  const m = (totalMins % 60).toString().padStart(2, '0')
  return `${h}:${m}`
})

// Normaliza cualquier formato de hora a HH:MM exacto que exista en TIME_OPTIONS
function normalizarHora(t: string): string {
  if (!t) return '09:00'
  // Limpiar y tomar solo HH:MM
  const hhmm = t.trim().slice(0, 5)
  // Verificar coincidencia exacta
  if (TIME_OPTIONS.includes(hhmm)) return hhmm
  // Redondear al slot de 30 min más cercano
  const parts = hhmm.split(':')
  const h = parseInt(parts[0]) || 0
  const m = parseInt(parts[1]) || 0
  const mins = h * 60 + m
  const redondeado = Math.round(mins / 30) * 30
  const rh = Math.floor(redondeado / 60).toString().padStart(2, '0')
  const rm = (redondeado % 60).toString().padStart(2, '0')
  const resultado = `${rh}:${rm}`
  if (TIME_OPTIONS.includes(resultado)) return resultado
  // Si sigue sin coincidir, buscar la opción más cercana
  let closest = TIME_OPTIONS[0]
  let minDiff = Infinity
  for (const opt of TIME_OPTIONS) {
    const [oh, om] = opt.split(':').map(Number)
    const diff = Math.abs((oh * 60 + om) - mins)
    if (diff < minDiff) { minDiff = diff; closest = opt }
  }
  return closest
}

function fmt12(t: string): string {
  const [h, m] = t.split(':')
  const hour = parseInt(h)
  const ampm = hour >= 12 ? 'PM' : 'AM'
  const h12 = hour > 12 ? hour - 12 : hour === 0 ? 12 : hour
  return `${h12}:${m} ${ampm}`
}

function calcSlots(inicio: string, fin: string): number {
  const [sh, sm] = inicio.split(':').map(Number)
  const [eh, em] = fin.split(':').map(Number)
  return Math.max(0, Math.floor(((eh * 60 + em) - (sh * 60 + sm)) / 30))
}

const DEFAULT_FORM: FormState = {
  nombre: '', horario_inicio: '09:00', horario_fin: '19:00',
  activo: true, whatsapp: '', notificaciones: true, email: '', password: '',
}

// ── Toggle visual ─────────────────────────────────────────────────────────────
function Toggle({ value, onChange, colorOn = 'bg-green-500' }: { value: boolean; onChange: (v: boolean) => void; colorOn?: string }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!value)}
      className={`w-10 h-6 rounded-full transition-colors relative shrink-0 ${value ? colorOn : 'bg-gray-300'}`}
    >
      <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all shadow-sm ${value ? 'left-5' : 'left-1'}`} />
    </button>
  )
}

// ── Mini Calendario ───────────────────────────────────────────────────────────
function MiniCalendar({
  mes,
  onMesChange,
  renderCell,
}: {
  mes: Date
  onMesChange: (d: Date) => void
  renderCell: (fechaStr: string, dia: number) => React.ReactNode
}) {
  const year = mes.getFullYear()
  const month = mes.getMonth()
  const firstDay = new Date(year, month, 1).getDay()
  const offset = firstDay === 0 ? 6 : firstDay - 1
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden">
      {/* Cabecera mes */}
      <div className="flex items-center justify-between px-3 py-2.5 bg-gray-50 border-b border-gray-200">
        <button type="button" onClick={() => onMesChange(new Date(year, month - 1, 1))}
          className="p-1 hover:bg-gray-200 rounded-lg transition-colors">
          <ChevronLeft size={14} />
        </button>
        <span className="text-xs font-semibold text-gray-700 capitalize">
          {mes.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })}
        </span>
        <button type="button" onClick={() => onMesChange(new Date(year, month + 1, 1))}
          className="p-1 hover:bg-gray-200 rounded-lg transition-colors">
          <ChevronRight size={14} />
        </button>
      </div>
      {/* Días semana */}
      <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-200">
        {['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'].map(d => (
          <div key={d} className="text-center text-[10px] font-semibold text-gray-400 py-1.5">{d}</div>
        ))}
      </div>
      {/* Celdas */}
      <div className="grid grid-cols-7 p-1.5 gap-0.5">
        {Array.from({ length: offset }).map((_, i) => <div key={`e-${i}`} />)}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const d = i + 1
          const fechaStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
          return <div key={fechaStr}>{renderCell(fechaStr, d)}</div>
        })}
      </div>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// MODAL DE HORARIO (3 pestañas)
// ════════════════════════════════════════════════════════════════════════════
function ModalHorario({
  open, onClose, especialista, onSaved,
}: {
  open: boolean
  onClose: () => void
  especialista: Especialista | null
  onSaved: () => void
}) {
  const supabase = createClient()
  const [tab, setTab] = useState<1 | 2 | 3>(1)
  const [saving, setSaving] = useState(false)

  // Pestaña 1
  const [horariosPorDia, setHorariosPorDia] = useState<HorarioDia[]>([])
  const [descansos, setDescansos] = useState<Descanso[]>([])

  // Pestaña 2
  const [diasBloqueados, setDiasBloqueados] = useState<DiaBloqueado[]>([])
  const [calMes2, setCalMes2] = useState(() => { const h = new Date(); return new Date(h.getFullYear(), h.getMonth(), 1) })

  // Pestaña 3
  const [fechasEspeciales, setFechasEspeciales] = useState<FechaEspecial[]>([])
  const [calMes3, setCalMes3] = useState(() => { const h = new Date(); return new Date(h.getFullYear(), h.getMonth(), 1) })
  const [editandoFecha, setEditandoFecha] = useState<FechaEspecial | null>(null)

  const hoyStr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })

  const cargarDatos = useCallback(async () => {
    if (!especialista) return
    const [{ data: h }, { data: d }, { data: db }, { data: fe }] = await Promise.all([
      supabase.from('horarios_especialista').select('*').eq('especialista_id', especialista.id).order('dia_semana'),
      supabase.from('descansos_especialista').select('*').eq('especialista_id', especialista.id).order('hora_inicio'),
      supabase.from('dias_bloqueados_especialista').select('*').eq('especialista_id', especialista.id).order('fecha'),
      supabase.from('fechas_especiales_especialista').select('*').eq('especialista_id', especialista.id).order('fecha'),
    ])
    // Normalizar HH:MM:SS → HH:MM y ajustar al slot más cercano
    console.log('Horarios RAW de Supabase:', JSON.stringify(h))
    const horariosNorm = ((h || []) as HorarioDia[]).map(x => {
      const ni = normalizarHora(x.hora_inicio)
      const nf = normalizarHora(x.hora_fin)
      console.log(`Día ${x.dia_semana}: ${x.hora_inicio} → ${ni} | ${x.hora_fin} → ${nf}`)
      return { ...x, hora_inicio: ni, hora_fin: nf }
    })
    setHorariosPorDia(horariosNorm)
    setDescansos(((d || []) as Descanso[]).map(x => ({ ...x, hora_inicio: normalizarHora(x.hora_inicio), hora_fin: normalizarHora(x.hora_fin) })))
    setDiasBloqueados((db || []) as DiaBloqueado[])
    setFechasEspeciales(((fe || []) as FechaEspecial[]).map(x => ({ ...x, hora_inicio: x.hora_inicio ? normalizarHora(x.hora_inicio) : undefined, hora_fin: x.hora_fin ? normalizarHora(x.hora_fin) : undefined })))
  }, [especialista, supabase])

  useEffect(() => {
    if (open && especialista) {
      setTab(1)
      cargarDatos()
    }
  }, [open, especialista, cargarDatos])

  // ── Pestaña 1: horario por día ──────────────────────────────────────────
  function toggleDia(num: number) {
    const existe = horariosPorDia.find(h => h.dia_semana === num)
    if (existe) {
      setHorariosPorDia(p => p.map(h => h.dia_semana === num ? { ...h, activo: !h.activo } : h))
    } else {
      setHorariosPorDia(p => [...p, { dia_semana: num, hora_inicio: '09:00', hora_fin: '19:00', activo: true }].sort((a, b) => a.dia_semana - b.dia_semana))
    }
  }

  function quitarDia(num: number) {
    setHorariosPorDia(p => p.filter(h => h.dia_semana !== num))
  }

  function updateDia(num: number, field: 'hora_inicio' | 'hora_fin', val: string) {
    setHorariosPorDia(p => p.map(h => h.dia_semana === num ? { ...h, [field]: val } : h))
  }

  // ── Pestaña 2: días bloqueados ──────────────────────────────────────────
  function toggleBloqueado(fechaStr: string) {
    if (fechaStr < hoyStr) return
    const existe = diasBloqueados.some(d => d.fecha === fechaStr)
    if (existe) setDiasBloqueados(p => p.filter(d => d.fecha !== fechaStr))
    else setDiasBloqueados(p => [...p, { fecha: fechaStr }].sort((a, b) => a.fecha.localeCompare(b.fecha)))
  }

  function limpiarMes() {
    const year = calMes2.getFullYear()
    const month = String(calMes2.getMonth() + 1).padStart(2, '0')
    setDiasBloqueados(p => p.filter(d => !d.fecha.startsWith(`${year}-${month}`)))
  }

  // ── Pestaña 3: fechas especiales ────────────────────────────────────────
  function clickFechaEspecial(fechaStr: string) {
    if (fechaStr < hoyStr) return
    const existente = fechasEspeciales.find(f => f.fecha === fechaStr)
    setEditandoFecha(existente ?? {
      fecha: fechaStr,
      trabaja: true,
      hora_inicio: especialista?.horario_inicio || '09:00',
      hora_fin: especialista?.horario_fin || '19:00',
      nota: '',
    })
  }

  function guardarFechaEspecial() {
    if (!editandoFecha) return
    setFechasEspeciales(p => {
      const sinEsta = p.filter(f => f.fecha !== editandoFecha.fecha)
      return [...sinEsta, editandoFecha].sort((a, b) => a.fecha.localeCompare(b.fecha))
    })
    setEditandoFecha(null)
  }

  function eliminarFechaEspecial(fechaStr: string) {
    setFechasEspeciales(p => p.filter(f => f.fecha !== fechaStr))
    if (editandoFecha?.fecha === fechaStr) setEditandoFecha(null)
  }

  // ── Guardar todo ────────────────────────────────────────────────────────
  async function handleGuardar() {
    if (!especialista) return
    setSaving(true)
    const id = especialista.id

    try {
      // Pestaña 1: horarios + descansos
      await supabase.from('horarios_especialista').delete().eq('especialista_id', id)
      if (horariosPorDia.length > 0) {
        await supabase.from('horarios_especialista').insert(
          horariosPorDia.map(h => ({ especialista_id: id, dia_semana: h.dia_semana, hora_inicio: h.hora_inicio, hora_fin: h.hora_fin, activo: h.activo }))
        )
      }

      await supabase.from('descansos_especialista').delete().eq('especialista_id', id)
      const descansosValidos = descansos.filter(d => d.hora_inicio < d.hora_fin)
      if (descansosValidos.length > 0) {
        await supabase.from('descansos_especialista').insert(
          descansosValidos.map(d => ({ especialista_id: id, hora_inicio: d.hora_inicio, hora_fin: d.hora_fin }))
        )
      }

      // Pestaña 2: días bloqueados
      await supabase.from('dias_bloqueados_especialista').delete().eq('especialista_id', id)
      if (diasBloqueados.length > 0) {
        await supabase.from('dias_bloqueados_especialista').insert(
          diasBloqueados.map(d => ({ especialista_id: id, fecha: d.fecha, motivo: d.motivo ?? null }))
        )
      }

      // Pestaña 3: fechas especiales
      await supabase.from('fechas_especiales_especialista').delete().eq('especialista_id', id)
      if (fechasEspeciales.length > 0) {
        await supabase.from('fechas_especiales_especialista').insert(
          fechasEspeciales.map(f => ({
            especialista_id: id,
            fecha: f.fecha,
            trabaja: f.trabaja,
            hora_inicio: f.trabaja ? f.hora_inicio ?? null : null,
            hora_fin: f.trabaja ? f.hora_fin ?? null : null,
            nota: f.nota ?? null,
          }))
        )
      }

      toast.success('✅ Horario guardado correctamente')
      onSaved()
      onClose()
    } catch (err) {
      console.error(err)
      toast.error('Error al guardar')
    } finally {
      setSaving(false)
    }
  }

  if (!especialista) return null

  const TABS = [
    { id: 1, label: 'Horario semanal',   icon: <Clock size={14} /> },
    { id: 2, label: 'Días no laborables', icon: <CalendarX size={14} /> },
    { id: 3, label: 'Fechas especiales',  icon: <Star size={14} /> },
  ] as const

  return (
    <Modal open={open} onClose={onClose} maxWidth="sm:max-w-xl">
      <Modal.Header
        title={`Horario — ${especialista.nombre}`}
        subtitle="Configura disponibilidad y excepciones"
        onClose={onClose}
      />

      {/* Pestañas */}
      <div className="flex border-b border-gray-100 px-4 gap-1 pt-2">
        {TABS.map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-t-xl transition-all border-b-2 ${
              tab === t.id
                ? 'text-beauty-secondary border-beauty-secondary bg-beauty-secondary/5'
                : 'text-gray-400 border-transparent hover:text-gray-600 hover:bg-gray-50'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* Contenido */}
      <div className="p-5 overflow-y-auto max-h-[60vh]">

        {/* ── PESTAÑA 1: Horario semanal ──────────────────────────────── */}
        {tab === 1 && (
          <div className="space-y-4">
            <p className="text-xs text-gray-400">
              Activa los días que trabaja y define el horario de entrada y salida.
              Si un día no está activado, no aparecerá disponible en la agenda.
            </p>

            {/* Días */}
            <div className="space-y-2">
              {DIAS.map(d => {
                const horario = horariosPorDia.find(h => h.dia_semana === d.num)
                const activo = horario?.activo ?? false

                return (
                  <div key={d.num} className={`rounded-xl border transition-all ${
                    activo ? 'border-beauty-primary/40 bg-beauty-primary/5' : 'border-gray-200 bg-gray-50'
                  }`}>
                    <div className="flex items-center gap-3 p-3">
                      {/* Toggle día */}
                      <Toggle
                        value={activo}
                        onChange={() => toggleDia(d.num)}
                        colorOn="bg-beauty-secondary"
                      />
                      <span className={`text-xs font-semibold w-16 shrink-0 ${activo ? 'text-gray-700' : 'text-gray-400'}`}>
                        {d.label}
                      </span>

                      {horario ? (
                        <>
                          <select value={horario.hora_inicio} disabled={!activo}
                            onChange={e => updateDia(d.num, 'hora_inicio', e.target.value)}
                            className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-beauty-primary disabled:opacity-40">
                            {TIME_OPTIONS.map(t => <option key={t} value={t}>{fmt12(t)}</option>)}
                          </select>
                          <span className="text-xs text-gray-400 shrink-0">–</span>
                          <select value={horario.hora_fin} disabled={!activo}
                            onChange={e => updateDia(d.num, 'hora_fin', e.target.value)}
                            className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-beauty-primary disabled:opacity-40">
                            {TIME_OPTIONS.map(t => <option key={t} value={t}>{fmt12(t)}</option>)}
                          </select>
                          <button type="button" onClick={() => quitarDia(d.num)}
                            className="p-1.5 text-gray-300 hover:text-red-400 hover:bg-red-50 rounded-lg transition-colors shrink-0" title="Quitar día">
                            <X size={12} />
                          </button>
                        </>
                      ) : (
                        <button type="button" onClick={() => toggleDia(d.num)}
                          className="text-xs text-beauty-secondary hover:underline ml-1">
                          + Configurar
                        </button>
                      )}
                    </div>
                    {horario && activo && (
                      <div className="px-3 pb-2">
                        <p className="text-[10px] text-gray-400">{calcSlots(horario.hora_inicio, horario.hora_fin)} slots de 30 min</p>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Descansos */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm font-medium text-gray-700 flex items-center gap-1.5">
                  <Coffee size={14} className="text-amber-500" />
                  Descansos / Breaks
                </label>
                <button type="button" onClick={() => setDescansos(p => [...p, { hora_inicio: '12:00', hora_fin: '13:00' }])}
                  className="flex items-center gap-1 text-xs text-beauty-secondary border border-beauty-secondary/40 px-2.5 py-1.5 rounded-lg hover:bg-beauty-rosa-claro transition-colors">
                  <Plus size={12} /> Añadir descanso
                </button>
              </div>
              {descansos.length === 0 ? (
                <p className="text-xs text-gray-400 bg-gray-50 rounded-xl p-3 text-center">
                  Sin descansos — el bot no bloqueará ninguna franja horaria
                </p>
              ) : (
                <div className="space-y-2">
                  {descansos.map((d, i) => (
                    <div key={i} className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl p-3">
                      <Coffee size={14} className="text-amber-500 shrink-0" />
                      <select value={d.hora_inicio} onChange={e => setDescansos(p => p.map((x, j) => j === i ? { ...x, hora_inicio: e.target.value } : x))}
                        className="flex-1 border border-amber-200 rounded-lg px-2 py-1.5 text-xs bg-white focus:outline-none">
                        {TIME_OPTIONS.map(t => <option key={t} value={t}>{fmt12(t)}</option>)}
                      </select>
                      <span className="text-xs text-gray-500 shrink-0">a</span>
                      <select value={d.hora_fin} onChange={e => setDescansos(p => p.map((x, j) => j === i ? { ...x, hora_fin: e.target.value } : x))}
                        className="flex-1 border border-amber-200 rounded-lg px-2 py-1.5 text-xs bg-white focus:outline-none">
                        {TIME_OPTIONS.map(t => <option key={t} value={t}>{fmt12(t)}</option>)}
                      </select>
                      <button type="button" onClick={() => setDescansos(p => p.filter((_, j) => j !== i))}
                        className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors shrink-0">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                  <p className="text-xs text-gray-400">ℹ️ No se ofrecerán citas que se superpongan con estos descansos.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── PESTAÑA 2: Días no laborables ───────────────────────────── */}
        {tab === 2 && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs text-gray-400">
                Bloquea fechas específicas en las que la especialista no trabajará.
                El resto de días de la semana sigue con su horario habitual.
              </p>
              <button type="button" onClick={limpiarMes}
                className="text-xs text-gray-400 hover:text-red-500 border border-gray-200 hover:border-red-300 px-2.5 py-1.5 rounded-lg transition-colors shrink-0">
                Limpiar mes
              </button>
            </div>

            <MiniCalendar
              mes={calMes2}
              onMesChange={setCalMes2}
              renderCell={(fechaStr, dia) => {
                const bloqueado = diasBloqueados.some(d => d.fecha === fechaStr)
                const pasado = fechaStr < hoyStr
                return (
                  <button type="button" onClick={() => toggleBloqueado(fechaStr)} disabled={pasado}
                    className={`w-full aspect-square rounded-lg text-xs font-medium transition-all flex items-center justify-center ${
                      bloqueado ? 'bg-red-500 text-white shadow-sm' : pasado ? 'text-gray-300 cursor-not-allowed' : 'hover:bg-red-50 hover:text-red-600 text-gray-600'
                    }`}>
                    {dia}
                  </button>
                )
              }}
            />

            {diasBloqueados.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-gray-500">Días bloqueados ({diasBloqueados.length})</p>
                {diasBloqueados.map(db => (
                  <div key={db.fecha} className="flex items-center justify-between bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    <span className="text-xs font-medium text-red-700">
                      🔴 {new Date(db.fecha + 'T12:00:00').toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                    <button type="button" onClick={() => setDiasBloqueados(p => p.filter(d => d.fecha !== db.fecha))}
                      className="p-1 text-red-400 hover:text-red-600 hover:bg-red-100 rounded-lg transition-colors">
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-gray-400 bg-gray-50 rounded-xl p-3 text-center">
                Sin días bloqueados — trabaja todos sus días laborales normalmente
              </p>
            )}
          </div>
        )}

        {/* ── PESTAÑA 3: Fechas especiales ─────────────────────────────── */}
        {tab === 3 && (
          <div className="space-y-4">
            <p className="text-xs text-gray-400">
              Define excepciones de horario para fechas específicas. Úsalo cuando trabaje diferente
              a su horario habitual o cuando no trabaje aunque sea su día normal.
            </p>

            <MiniCalendar
              mes={calMes3}
              onMesChange={setCalMes3}
              renderCell={(fechaStr, dia) => {
                const especial = fechasEspeciales.find(f => f.fecha === fechaStr)
                const pasado = fechaStr < hoyStr
                const esEditando = editandoFecha?.fecha === fechaStr
                return (
                  <button type="button" onClick={() => clickFechaEspecial(fechaStr)} disabled={pasado}
                    className={`w-full aspect-square rounded-lg text-xs font-medium transition-all flex items-center justify-center ${
                      esEditando
                        ? 'bg-beauty-secondary text-white ring-2 ring-beauty-secondary/50'
                        : especial && !especial.trabaja
                          ? 'bg-red-400 text-white'
                          : especial && especial.trabaja
                            ? 'bg-amber-400 text-white'
                            : pasado
                              ? 'text-gray-300 cursor-not-allowed'
                              : 'hover:bg-amber-50 hover:text-amber-600 text-gray-600'
                    }`}>
                    {dia}
                  </button>
                )
              }}
            />

            {/* Leyenda */}
            <div className="flex gap-3 text-[10px] text-gray-500">
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-400 inline-block" /> Horario diferente</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-400 inline-block" /> No trabaja</span>
            </div>

            {/* Editor de fecha especial */}
            {editandoFecha && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-amber-800">
                    📅 {new Date(editandoFecha.fecha + 'T12:00:00').toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })}
                  </p>
                  <button type="button" onClick={() => setEditandoFecha(null)}
                    className="p-1 text-amber-500 hover:text-amber-700 rounded-lg">
                    <X size={14} />
                  </button>
                </div>

                {/* Toggle trabaja / no trabaja */}
                <div className="flex items-center gap-3">
                  <Toggle
                    value={editandoFecha.trabaja}
                    onChange={v => setEditandoFecha(p => p ? { ...p, trabaja: v } : p)}
                    colorOn="bg-amber-500"
                  />
                  <span className="text-xs font-medium text-gray-700">
                    {editandoFecha.trabaja ? 'Trabaja con horario diferente' : 'No trabaja ese día'}
                  </span>
                </div>

                {/* Horario especial */}
                {editandoFecha.trabaja && (
                  <div className="flex items-center gap-2">
                    <select value={editandoFecha.hora_inicio || '09:00'}
                      onChange={e => setEditandoFecha(p => p ? { ...p, hora_inicio: e.target.value } : p)}
                      className="flex-1 border border-amber-200 rounded-lg px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-amber-400">
                      {TIME_OPTIONS.map(t => <option key={t} value={t}>{fmt12(t)}</option>)}
                    </select>
                    <span className="text-xs text-gray-500 shrink-0">–</span>
                    <select value={editandoFecha.hora_fin || '19:00'}
                      onChange={e => setEditandoFecha(p => p ? { ...p, hora_fin: e.target.value } : p)}
                      className="flex-1 border border-amber-200 rounded-lg px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-amber-400">
                      {TIME_OPTIONS.map(t => <option key={t} value={t}>{fmt12(t)}</option>)}
                    </select>
                  </div>
                )}

                {/* Nota */}
                <input
                  type="text"
                  value={editandoFecha.nota || ''}
                  onChange={e => setEditandoFecha(p => p ? { ...p, nota: e.target.value } : p)}
                  placeholder="Nota opcional (ej: Cita médica, Sale temprano...)"
                  className="w-full border border-amber-200 rounded-lg px-3 py-2 text-xs bg-white focus:outline-none focus:border-amber-400"
                />

                <div className="flex gap-2">
                  <button type="button" onClick={guardarFechaEspecial}
                    className="flex-1 bg-amber-500 text-white text-xs font-semibold py-2 rounded-lg hover:bg-amber-600 transition-colors">
                    Confirmar fecha
                  </button>
                  {fechasEspeciales.find(f => f.fecha === editandoFecha.fecha) && (
                    <button type="button" onClick={() => eliminarFechaEspecial(editandoFecha.fecha)}
                      className="px-3 py-2 text-red-500 hover:text-red-700 hover:bg-red-50 border border-red-200 rounded-lg text-xs transition-colors">
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Lista de fechas especiales */}
            {fechasEspeciales.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-gray-500">Fechas configuradas ({fechasEspeciales.length})</p>
                {fechasEspeciales.map(fe => (
                  <div key={fe.fecha} className={`flex items-start justify-between rounded-xl px-3 py-2 border ${
                    fe.trabaja ? 'bg-amber-50 border-amber-200' : 'bg-red-50 border-red-200'
                  }`}>
                    <div className="min-w-0">
                      <p className={`text-xs font-medium ${fe.trabaja ? 'text-amber-800' : 'text-red-700'}`}>
                        {fe.trabaja ? '🟡' : '🔴'}{' '}
                        {new Date(fe.fecha + 'T12:00:00').toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' })}
                        {fe.trabaja && fe.hora_inicio && fe.hora_fin && (
                          <span className="ml-2 font-normal">{fmt12(fe.hora_inicio)} – {fmt12(fe.hora_fin)}</span>
                        )}
                      </p>
                      {fe.nota && <p className="text-[10px] text-gray-500 mt-0.5">{fe.nota}</p>}
                    </div>
                    <button type="button" onClick={() => eliminarFechaEspecial(fe.fecha)}
                      className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0 ml-2">
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer fijo */}
      <Modal.Footer>
        <div className="flex gap-3">
          <button type="button" onClick={onClose}
            className="flex-1 border-2 border-gray-200 py-3 rounded-xl text-sm font-medium hover:bg-gray-50 transition-colors">
            Cancelar
          </button>
          <button type="button" onClick={handleGuardar} disabled={saving}
            className="flex-1 btn-beauty justify-center py-3 disabled:opacity-50">
            {saving ? <><RefreshCw size={15} className="animate-spin" /> Guardando...</> : <><Save size={15} /> Guardar horario</>}
          </button>
        </div>
      </Modal.Footer>
    </Modal>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// MODAL CREAR / EDITAR ESPECIALISTA
// ════════════════════════════════════════════════════════════════════════════
function ModalEspecialista({
  open, onClose, editando, onSaved,
}: {
  open: boolean
  onClose: () => void
  editando: Especialista | null
  onSaved: () => void
}) {
  const supabase = createClient()
  const [form, setForm] = useState<FormState>(DEFAULT_FORM)
  const [diasSelected, setDiasSelected] = useState<number[]>([1, 2, 3, 4, 5, 6])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    if (editando) {
      setForm({
        nombre: editando.nombre,
        horario_inicio: normalizarHora(editando.horario_inicio || '09:00'),
        horario_fin: normalizarHora(editando.horario_fin || '19:00'),
        activo: editando.activo,
        whatsapp: editando.whatsapp || '',
        notificaciones: editando.notificaciones !== false,
        email: '', password: '',
      })
      setDiasSelected(editando.dias_laborales || [1, 2, 3, 4, 5, 6])
    } else {
      setForm(DEFAULT_FORM)
      setDiasSelected([1, 2, 3, 4, 5, 6])
    }
  }, [open, editando])

  async function handleSave() {
    if (!form.nombre.trim()) { toast.error('El nombre es requerido'); return }
    if (!editando) {
      if (!form.email.trim()) { toast.error('El correo es requerido'); return }
      if (!form.password.trim() || form.password.length < 6) { toast.error('La contraseña debe tener al menos 6 caracteres'); return }
    }
    setSaving(true)

    const payload = {
      nombre: form.nombre.trim(),
      horario_inicio: form.horario_inicio,
      horario_fin: form.horario_fin,
      activo: form.activo,
      dias_laborales: diasSelected,
      whatsapp: form.whatsapp.trim() || null,
      notificaciones: form.notificaciones,
    }

    if (editando) {
      const { error } = await supabase.from('especialistas').update(payload).eq('id', editando.id)
      if (error) { toast.error('Error: ' + error.message) }
      else { toast.success(`✅ ${form.nombre} actualizada`); onSaved(); onClose() }
    } else {
      // Crear usuario Auth primero
      const authRes = await fetch('/api/especialistas/crear-usuario-temp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email.trim().toLowerCase(), password: form.password, nombre: form.nombre }),
      })
      const authResult = await authRes.json()
      if (!authRes.ok) { toast.error('Error al crear acceso: ' + authResult.error); setSaving(false); return }

      const { error: espError, data: newEsp } = await supabase
        .from('especialistas')
        .insert({ ...payload, id: authResult.userId })
        .select('id').single()

      if (espError) {
        await fetch('/api/especialistas/eliminar-usuario', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: authResult.userId }) }).catch(() => {})
        toast.error('Error al crear especialista'); setSaving(false); return
      }

      await fetch('/api/especialistas/crear-usuario', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email.trim().toLowerCase(), password: form.password, nombre: form.nombre, especialista_id: newEsp.id, existing_user_id: authResult.userId }),
      }).catch(() => {})

      toast.success(`✅ ${form.nombre} creada correctamente`); onSaved(); onClose()
    }
    setSaving(false)
  }

  async function handleEliminar() {
    if (!editando) return
    if (!confirm(`¿Eliminar a ${editando.nombre}? Esta acción no se puede deshacer.`)) return
    setSaving(true)
    const { error } = await supabase.from('especialistas').delete().eq('id', editando.id)
    if (error) toast.error('Error al eliminar: ' + error.message)
    else { toast.success(`🗑️ ${editando.nombre} eliminada`); onSaved(); onClose() }
    setSaving(false)
  }

  return (
    <Modal open={open} onClose={onClose} maxWidth="sm:max-w-lg">
      <Modal.Header
        title={editando ? 'Editar especialista' : 'Nueva especialista'}
        onClose={onClose}
      />
      <div className="p-5 space-y-4">

        {/* Nombre */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Nombre completo *</label>
          <input type="text" value={form.nombre}
            onChange={e => setForm(f => ({ ...f, nombre: e.target.value }))}
            className="input-beauty" placeholder="Nombre de la especialista" />
        </div>

        {/* WhatsApp */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">WhatsApp</label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">+57</span>
            <input type="text" value={form.whatsapp}
              onChange={e => setForm(f => ({ ...f, whatsapp: e.target.value }))}
              className="input-beauty pl-10" placeholder="3001234567" />
          </div>
          <p className="text-xs text-gray-400 mt-1">Número donde recibirá alertas de nuevas citas</p>
        </div>

        {/* Horario global */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Apertura (global)</label>
            <select value={form.horario_inicio} onChange={e => setForm(f => ({ ...f, horario_inicio: e.target.value }))} className="input-beauty">
              {TIME_OPTIONS.map(t => <option key={t} value={t}>{fmt12(t)}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Cierre (global)</label>
            <select value={form.horario_fin} onChange={e => setForm(f => ({ ...f, horario_fin: e.target.value }))} className="input-beauty">
              {TIME_OPTIONS.map(t => <option key={t} value={t}>{fmt12(t)}</option>)}
            </select>
          </div>
        </div>
        <p className="text-xs text-gray-400 -mt-2">Horario de respaldo. Configura por día en "Horario".</p>

        {/* Días laborales */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Días laborales (global)</label>
          <div className="flex gap-2 flex-wrap">
            {DIAS.map(d => (
              <button key={d.num} type="button"
                onClick={() => setDiasSelected(p => p.includes(d.num) ? p.filter(x => x !== d.num) : [...p, d.num].sort())}
                className={`px-3 py-2 rounded-xl text-sm font-medium transition-all ${
                  diasSelected.includes(d.num) ? 'bg-beauty-secondary text-beauty-text shadow-beauty' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                }`}>
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {/* Notificaciones */}
        <div className="flex items-center gap-3 bg-gray-50 rounded-xl p-3 cursor-pointer"
          onClick={() => setForm(f => ({ ...f, notificaciones: !f.notificaciones }))}>
          <Toggle value={form.notificaciones} onChange={v => setForm(f => ({ ...f, notificaciones: v }))} />
          <div>
            <p className="text-sm font-medium text-gray-700">{form.notificaciones ? '🔔 Notificaciones activas' : '🔕 Notificaciones desactivadas'}</p>
            <p className="text-xs text-gray-400">Le enviará WhatsApp al confirmar cada cita</p>
          </div>
        </div>

        {/* Activo */}
        <div className="flex items-center gap-3 bg-gray-50 rounded-xl p-3 cursor-pointer"
          onClick={() => setForm(f => ({ ...f, activo: !f.activo }))}>
          <Toggle value={form.activo} onChange={v => setForm(f => ({ ...f, activo: v }))} />
          <label className="text-sm font-medium text-gray-700 cursor-pointer">
            {form.activo ? 'Activa — visible para clientes' : 'Inactiva — no aparece en la agenda'}
          </label>
        </div>

        {/* Credenciales — solo al crear */}
        {!editando && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-3">
            <p className="text-xs font-semibold text-blue-700">🔑 Acceso al panel de especialista</p>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Correo electrónico *</label>
              <input type="email" value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                className="input-beauty" placeholder="especialista@ejemplo.com" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Contraseña inicial *</label>
              <input type="password" value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                className="input-beauty" placeholder="Mínimo 6 caracteres" />
            </div>
          </div>
        )}

        {/* Botones */}
        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onClose}
            className="flex-1 border-2 border-gray-200 py-3 rounded-xl text-sm font-medium hover:bg-gray-50 transition-colors">
            Cancelar
          </button>
          <button type="button" onClick={handleSave} disabled={saving}
            className="flex-1 btn-beauty justify-center py-3 disabled:opacity-50">
            {saving ? 'Guardando...' : <><Save size={16} />{editando ? 'Guardar' : 'Crear especialista'}</>}
          </button>
        </div>

        {editando && (
          <button type="button" onClick={handleEliminar} disabled={saving}
            className="w-full text-xs text-red-500 hover:text-red-700 hover:bg-red-50 py-2 rounded-xl transition-colors border border-red-200">
            🗑️ Eliminar especialista permanentemente
          </button>
        )}
      </div>
    </Modal>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// VISTA PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════
export default function EspecialistasView() {
  const supabase = createClient()
  const [especialistas, setEspecialistas] = useState<Especialista[]>([])
  const [loading, setLoading] = useState(true)
  const [waStatus, setWaStatus] = useState<'checking' | 'connected' | 'disconnected'>('checking')
  const [sendingTest, setSendingTest] = useState<string | null>(null)

  // Mapas para tarjetas
  const [descansosMap, setDescansosMap] = useState<Record<string, Descanso[]>>({})
  const [diasBloqueadosMap, setDiasBloqueadosMap] = useState<Record<string, DiaBloqueado[]>>({})
  const [horariosPorDiaMap, setHorariosPorDiaMap] = useState<Record<string, HorarioDia[]>>({})

  // Modales
  const [modalEditar, setModalEditar] = useState<{ open: boolean; esp: Especialista | null }>({ open: false, esp: null })
  const [modalHorario, setModalHorario] = useState<{ open: boolean; esp: Especialista | null }>({ open: false, esp: null })

  useEffect(() => { loadData(); checkWaStatus() }, [])

  async function checkWaStatus() {
    setWaStatus('checking')
    try {
      const res = await fetch('/api/whatsapp/status')
      const data = await res.json()
      setWaStatus(data.connected ? 'connected' : 'disconnected')
    } catch { setWaStatus('disconnected') }
  }

  async function loadData() {
    setLoading(true)
    const [{ data }, { data: desc }, { data: db }, { data: hor }] = await Promise.all([
      supabase.from('especialistas').select('*').order('nombre'),
      supabase.from('descansos_especialista').select('especialista_id, hora_inicio, hora_fin').order('hora_inicio'),
      supabase.from('dias_bloqueados_especialista').select('especialista_id, fecha, motivo').order('fecha'),
      supabase.from('horarios_especialista').select('especialista_id, dia_semana, hora_inicio, hora_fin, activo').order('dia_semana'),
    ])
    setEspecialistas((data as Especialista[]) || [])

    const dm: Record<string, Descanso[]> = {}
    for (const d of desc || []) {
      const k = d.especialista_id as string
      if (!dm[k]) dm[k] = []
      dm[k].push({ hora_inicio: d.hora_inicio as string, hora_fin: d.hora_fin as string })
    }
    setDescansosMap(dm)

    const dbm: Record<string, DiaBloqueado[]> = {}
    for (const d of db || []) {
      const k = d.especialista_id as string
      if (!dbm[k]) dbm[k] = []
      dbm[k].push({ fecha: d.fecha as string, motivo: d.motivo as string | undefined })
    }
    setDiasBloqueadosMap(dbm)

    const hm: Record<string, HorarioDia[]> = {}
    for (const h of hor || []) {
      const k = h.especialista_id as string
      if (!hm[k]) hm[k] = []
      hm[k].push({ dia_semana: h.dia_semana as number, hora_inicio: h.hora_inicio as string, hora_fin: h.hora_fin as string, activo: h.activo as boolean })
    }
    setHorariosPorDiaMap(hm)
    setLoading(false)
  }

  async function enviarPrueba(e: Especialista) {
    if (!e.whatsapp) { toast.error('Sin número WhatsApp configurado'); return }
    setSendingTest(e.id)
    try {
      const res = await fetch(`/api/especialistas/${e.id}/notificar`, { method: 'POST' })
      const data = await res.json()
      if (data.ok) toast.success(`✅ Prueba enviada a ${e.nombre}`)
      else toast.error(`❌ ${data.error || 'No se pudo enviar'}`)
    } catch { toast.error('Error de conexión') }
    finally { setSendingTest(null) }
  }

  const hoyStr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })

  return (
    <div className="space-y-5 animate-fade-in">

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-beauty-text flex items-center gap-2">
            <User size={22} className="text-beauty-secondary" /> Especialistas
          </h2>
          <p className="text-gray-500 text-sm">Gestiona horarios y disponibilidad</p>
        </div>
        <div className="flex items-center gap-3">
          {waStatus === 'connected' ? (
            <span className="flex items-center gap-1.5 bg-green-100 text-green-700 text-xs font-semibold px-3 py-1.5 rounded-full">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" /> WhatsApp 🟢
            </span>
          ) : waStatus === 'disconnected' ? (
            <span onClick={checkWaStatus} className="flex items-center gap-1.5 bg-red-100 text-red-600 text-xs font-semibold px-3 py-1.5 rounded-full cursor-pointer hover:bg-red-200 transition-colors">
              <span className="w-2 h-2 bg-red-500 rounded-full" /> WhatsApp 🔴
            </span>
          ) : (
            <span className="flex items-center gap-1.5 bg-gray-100 text-gray-500 text-xs font-semibold px-3 py-1.5 rounded-full">
              <RefreshCw size={11} className="animate-spin" /> Verificando...
            </span>
          )}
          <button onClick={() => setModalEditar({ open: true, esp: null })} className="btn-beauty text-sm py-2">
            <Plus size={16} /> Nueva
          </button>
        </div>
      </div>

      {/* Info box */}
      <div className="bg-beauty-secondary/10 border border-beauty-secondary/30 rounded-xl p-4 flex items-start gap-3">
        <Clock size={18} className="text-beauty-secondary mt-0.5 shrink-0" />
        <div className="text-sm">
          <p className="font-semibold text-beauty-text">Horario del bot de WhatsApp</p>
          <p className="text-gray-600 mt-0.5">El bot ofrece citas dentro del horario de cada especialista. Los cambios se aplican automáticamente.</p>
        </div>
      </div>

      {/* Cards */}
      {loading ? (
        <div className="beauty-card p-8 text-center text-gray-400">Cargando...</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {especialistas.map(e => (
            <div key={e.id} className="beauty-card p-5">

              {/* Cabecera tarjeta */}
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-beauty-primary flex items-center justify-center shrink-0">
                    <span className="text-white font-bold text-lg">{e.nombre.charAt(0)}</span>
                  </div>
                  <div>
                    <p className="font-bold text-beauty-text">{e.nombre}</p>
                    <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${
                      e.activo ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'
                    }`}>
                      {e.activo ? <><CheckCircle size={10} /> Activa</> : <><XCircle size={10} /> Inactiva</>}
                    </span>
                  </div>
                </div>
                {/* 3 botones */}
                <div className="flex gap-1.5">
                  <button onClick={() => setModalHorario({ open: true, esp: e })}
                    className="flex items-center gap-1 text-xs bg-beauty-secondary/10 text-beauty-secondary border border-beauty-secondary/30 px-2.5 py-1.5 rounded-lg hover:bg-beauty-secondary/20 transition-colors font-medium">
                    <Calendar size={12} /> Horario
                  </button>
                  <button onClick={() => setModalEditar({ open: true, esp: e })}
                    className="p-2 hover:bg-beauty-rosa-claro rounded-xl transition-colors" title="Editar">
                    <Edit size={15} className="text-beauty-secondary" />
                  </button>
                </div>
              </div>

              {/* Horarios por día */}
              {horariosPorDiaMap[e.id]?.filter(h => h.activo).length > 0 ? (
                <div className="bg-beauty-primary/5 border border-beauty-primary/20 rounded-xl p-3 mb-2">
                  <div className="flex items-center gap-1.5 mb-2">
                    <Clock size={13} className="text-beauty-primary" />
                    <p className="text-xs font-semibold text-beauty-primary">Horario por día</p>
                  </div>
                  <div className="space-y-1">
                    {horariosPorDiaMap[e.id].filter(h => h.activo).sort((a, b) => a.dia_semana - b.dia_semana).map((h, i) => {
                      const dia = DIAS.find(d => d.num === h.dia_semana)
                      return (
                        <div key={i} className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-gray-600 w-8">{dia?.short}</span>
                          <span className="text-gray-500">{fmt12(h.hora_inicio)} – {fmt12(h.hora_fin)}</span>
                          <span className="text-gray-400">{calcSlots(h.hora_inicio, h.hora_fin)} slots</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <div className="bg-beauty-rosa-claro rounded-xl p-3 mb-2">
                  <p className="text-xs font-semibold text-gray-600 mb-1">Horario global</p>
                  <p className="text-beauty-text text-sm font-medium">{fmt12(e.horario_inicio)} — {fmt12(e.horario_fin)}</p>
                  <div className="flex gap-1 flex-wrap mt-2">
                    {DIAS.map(d => (
                      <span key={d.num} className={`w-6 h-6 rounded flex items-center justify-center text-[10px] font-bold ${
                        e.dias_laborales?.includes(d.num) ? 'bg-beauty-secondary text-beauty-text' : 'bg-gray-100 text-gray-300'
                      }`}>{d.short}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* Descansos */}
              {descansosMap[e.id]?.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-2">
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <Coffee size={12} className="text-amber-500" />
                    <p className="text-xs font-semibold text-amber-700">Descansos</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {descansosMap[e.id].map((d, i) => (
                      <span key={i} className="text-[10px] bg-amber-100 text-amber-700 font-medium px-2 py-0.5 rounded-full">
                        {fmt12(d.hora_inicio)} – {fmt12(d.hora_fin)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Días bloqueados próximos */}
              {(() => {
                const proximos = (diasBloqueadosMap[e.id] || []).filter(d => d.fecha >= hoyStr).slice(0, 3)
                if (!proximos.length) return null
                return (
                  <div className="bg-red-50 border border-red-200 rounded-xl p-3 mb-2">
                    <div className="flex items-center gap-1.5 mb-1.5">
                      <CalendarX size={12} className="text-red-500" />
                      <p className="text-xs font-semibold text-red-700">Días no disponibles</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {proximos.map((d, i) => (
                        <span key={i} className="text-[10px] bg-red-100 text-red-700 font-medium px-2 py-0.5 rounded-full">
                          🔴 {new Date(d.fecha + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}
                        </span>
                      ))}
                    </div>
                  </div>
                )
              })()}

              {/* WhatsApp prueba */}
              <div className="bg-gray-50 rounded-xl p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  {e.whatsapp ? (
                    <span className="flex items-center gap-1 text-green-700 text-xs font-medium truncate">
                      <Wifi size={13} className="text-green-500 shrink-0" /> {e.whatsapp}
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-red-500 text-xs font-medium">
                      <WifiOff size={13} /> Sin WhatsApp
                    </span>
                  )}
                </div>
                <button onClick={() => enviarPrueba(e)} disabled={!e.whatsapp || sendingTest === e.id}
                  className="flex items-center gap-1 text-xs bg-green-50 border border-green-200 text-green-700 px-2.5 py-1.5 rounded-lg hover:bg-green-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0">
                  {sendingTest === e.id ? <><RefreshCw size={11} className="animate-spin" /> Enviando...</> : <><Send size={11} /> Prueba</>}
                </button>
              </div>

            </div>
          ))}
        </div>
      )}

      {especialistas.length === 0 && !loading && (
        <div className="beauty-card p-10 text-center">
          <AlertCircle size={32} className="mx-auto text-gray-300 mb-3" />
          <p className="text-gray-400 font-medium">No hay especialistas aún</p>
          <p className="text-gray-400 text-sm mt-1">Crea la primera con el botón "Nueva"</p>
        </div>
      )}

      {/* Modal crear/editar */}
      <ModalEspecialista
        open={modalEditar.open}
        onClose={() => setModalEditar({ open: false, esp: null })}
        editando={modalEditar.esp}
        onSaved={loadData}
      />

      {/* Modal horario */}
      <ModalHorario
        open={modalHorario.open}
        onClose={() => setModalHorario({ open: false, esp: null })}
        especialista={modalHorario.esp}
        onSaved={loadData}
      />
    </div>
  )
}
