import { createAdminClient } from './supabase/server'
import { addMinutes } from './utils'

export interface AvailableSlot {
  hora: string
  especialista_id: string
  especialista_nombre: string
  fecha_inicio: string
  fecha_fin: string
}

/**
 * Genera los slots disponibles para una fecha y duración dadas.
 *
 * REGLA FUNDAMENTAL:
 *   Un slot es válido si y solo si:
 *     - current >= workStart
 *     - current + duracion <= workEnd   ← el servicio completo debe terminar ANTES del cierre
 *     - No choca con ninguna cita existente
 *
 * Esto garantiza que un servicio de 60 min con cierre a las 19:00
 * ofrezca como último slot las 18:00 (termina exactamente a las 19:00),
 * nunca las 19:00 (terminaría a las 20:00).
 */
export async function getAvailableSlots(
  fecha: Date,
  duracionMinutos: number,
  especialistaId?: string,
  excluirCitaId?: string
): Promise<AvailableSlot[]> {
  const supabase = await createAdminClient()

  // ── Obtener especialistas activos ───────────────────────────────────────
  let query = supabase.from('especialistas').select('*').eq('activo', true)
  if (especialistaId) {
    query = query.eq('id', especialistaId)
  }
  const { data: especialistas } = await query
  if (!especialistas?.length) return []

  // ── Obtener la fecha del día en Colombia ────────────────────────────────
  const fechaStr = fecha.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }) // YYYY-MM-DD

  // ── Obtener citas del día (solo confirmadas o en proceso) ───────────────
  const dayStart = new Date(`${fechaStr}T00:00:00-05:00`)
  const dayEnd   = new Date(`${fechaStr}T23:59:59-05:00`)

  let citasQuery = supabase
    .from('citas')
    .select('id, especialista_id, fecha_inicio, fecha_fin')
    .gte('fecha_inicio', dayStart.toISOString())
    .lte('fecha_inicio', dayEnd.toISOString())
    .in('estado', ['confirmada', 'en_proceso'])

  // Exclude the appointment being edited so its own slot doesn't block itself
  if (excluirCitaId) {
    citasQuery = citasQuery.neq('id', excluirCitaId)
  }

  const { data: citas } = await citasQuery

  // ── Obtener descansos de todas las especialistas ─────────────────────────
  const { data: descansos } = await supabase
    .from('descansos_especialista')
    .select('especialista_id, hora_inicio, hora_fin')

  // ── Obtener días bloqueados que coincidan con esta fecha ──────────────
  const { data: diasBloqueados } = await supabase
    .from('dias_bloqueados_especialista')
    .select('especialista_id')
    .eq('fecha', fechaStr)

  const especialistasBloqueados = new Set(
    (diasBloqueados || []).map(d => d.especialista_id as string)
  )

  // ── Obtener fechas especiales que coincidan con esta fecha ─────────────
  const { data: fechasEspeciales } = await supabase
    .from('fechas_especiales_especialista')
    .select('especialista_id, trabaja, hora_inicio, hora_fin')
    .eq('fecha', fechaStr)

  // Mapear especialista_id → fecha especial
  const fechasEspecialesMap = new Map<string, { trabaja: boolean; hora_inicio?: string; hora_fin?: string }>()
  for (const fe of fechasEspeciales || []) {
    fechasEspecialesMap.set(fe.especialista_id as string, {
      trabaja:     fe.trabaja as boolean,
      hora_inicio: fe.hora_inicio as string | undefined,
      hora_fin:    fe.hora_fin as string | undefined,
    })
  }

  // ── Obtener horarios específicos por día (si existen) ──────────────────
  const { data: horariosEspecificos } = await supabase
    .from('horarios_especialista')
    .select('especialista_id, dia_semana, hora_inicio, hora_fin, activo')

  // Mapear horarios por especialista_id → día_semana
  const horariosMap = new Map<string, Map<number, { inicio: string; fin: string; activo: boolean }>>()
  for (const h of horariosEspecificos || []) {
    if (!horariosMap.has(h.especialista_id as string)) {
      horariosMap.set(h.especialista_id as string, new Map())
    }
    horariosMap.get(h.especialista_id as string)!.set(h.dia_semana as number, {
      inicio: h.hora_inicio as string,
      fin: h.hora_fin as string,
      activo: h.activo as boolean,
    })
  }

  const slots: AvailableSlot[] = []

  for (const esp of especialistas) {
    // ── Verificar si hay fecha especial para este día ─────────────────────
    const fechaEspecial = fechasEspecialesMap.get(esp.id)

    // Fecha especial con trabaja=true sobreescribe cualquier bloqueo
    if (fechaEspecial && fechaEspecial.trabaja) {
      // Continúa — se usará el horario especial más abajo
    } else {
      // Sin fecha especial: verificar si está bloqueada
      if (especialistasBloqueados.has(esp.id)) continue
      // Fecha especial con trabaja=false: no trabaja ese día
      if (fechaEspecial && !fechaEspecial.trabaja) continue
    }

    // ── Obtener día de la semana (0=Dom, 1=Lun ... 6=Sáb) ─────────────────
    const dayOfWeek = new Date(`${fechaStr}T12:00:00-05:00`).getDay()

    // ── Verificar si tiene horario específico para este día ───────────────
    const horarioEspecifico = horariosMap.get(esp.id)?.get(dayOfWeek)

    let startH: number, startM: number, endH: number, endM: number

    // Prioridad: 1) Fecha especial con horario diferente
    //            2) Horario específico del día de la semana
    //            3) Horario global de la especialista
    if (fechaEspecial && fechaEspecial.trabaja && fechaEspecial.hora_inicio && fechaEspecial.hora_fin) {
      // Fecha especial con horario propio — ignora todo lo demás
      const [sh, sm] = fechaEspecial.hora_inicio.slice(0, 5).split(':').map(Number)
      const [eh, em] = fechaEspecial.hora_fin.slice(0, 5).split(':').map(Number)
      startH = sh; startM = sm; endH = eh; endM = em
    } else if (fechaEspecial && fechaEspecial.trabaja) {
      // Fecha especial sin horario propio → usa horario global como fallback
      const [sh, sm] = (esp.horario_inicio || '09:00').split(':').map(Number)
      const [eh, em] = (esp.horario_fin || '19:00').split(':').map(Number)
      startH = sh; startM = sm; endH = eh; endM = em
    } else if (horarioEspecifico && horarioEspecifico.activo) {
      const [sh, sm] = horarioEspecifico.inicio.split(':').map(Number)
      const [eh, em] = horarioEspecifico.fin.split(':').map(Number)
      startH = sh; startM = sm; endH = eh; endM = em
    } else if (horarioEspecifico && !horarioEspecifico.activo) {
      continue
    } else {
      // Sin fecha especial ni horario específico → verificar días laborales globales
      const diasLaborales: number[] = esp.dias_laborales || [1, 2, 3, 4, 5, 6]
      if (!diasLaborales.includes(dayOfWeek)) continue
      const [sh, sm] = (esp.horario_inicio || '09:00').split(':').map(Number)
      const [eh, em] = (esp.horario_fin || '19:00').split(':').map(Number)
      startH = sh; startM = sm; endH = eh; endM = em
    }
    const workStart = new Date(
      `${fechaStr}T${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}:00-05:00`
    )
    const workEnd = new Date(
      `${fechaStr}T${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}:00-05:00`
    )

    // ── Si el día es HOY en Colombia, el slot debe ser en el futuro ───────
    // Nunca ofrecer horarios que ya pasaron
    const ahoraCol = new Date() // hora real del servidor
    const esHoy = fechaStr === ahoraCol.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
    const inicioEfectivo = esHoy && ahoraCol > workStart ? ahoraCol : workStart

    // ── Construir intervalos ocupados para esta especialista ────────────
    const occupied = (citas || [])
      .filter(c => c.especialista_id === esp.id)
      .map(c => ({
        inicio: new Date(c.fecha_inicio),
        fin:    new Date(c.fecha_fin),
      }))

    // ── Agregar descansos como intervalos bloqueados ─────────────────────
    // Los descansos tienen hora_inicio / hora_fin en formato HH:MM o HH:MM:SS
    const descansosEsp = (descansos || [])
      .filter(d => d.especialista_id === esp.id)
      .map(d => {
        const hi = (d.hora_inicio as string).slice(0, 5) // HH:MM
        const hf = (d.hora_fin   as string).slice(0, 5)
        return {
          inicio: new Date(`${fechaStr}T${hi}:00-05:00`),
          fin:    new Date(`${fechaStr}T${hf}:00-05:00`),
        }
      })

    const allBlocked = [...occupied, ...descansosEsp]

    // ── Generar slots ────────────────────────────────────────────────────
    //
    // Paso del slot configurable — actualmente 30 min.
    // La condición de corte es:  slotEnd <= workEnd
    //   → el servicio debe TERMINAR dentro o exactamente al cierre.
    //   → NUNCA se ofrece un slot que haga que la cita pase del horario.
    //
    const paso = 30 // minutos entre slots — podría venir de config en el futuro

    // Calcular el primer slot: si es hoy, empezar desde el próximo slot
    // futuro redondeado hacia arriba al siguiente múltiplo de 30 min
    let current = new Date(workStart)
    if (esHoy && inicioEfectivo > workStart) {
      // Redondear hacia ARRIBA al próximo múltiplo de 30 min
      const base = new Date(inicioEfectivo)
      const mins = base.getMinutes()
      const secs = base.getSeconds()
      // Si ya está exactamente en :00 o :30 y no han pasado segundos, usar ese slot
      // Si hay segundos extra o está entre múltiplos, ir al siguiente
      if (secs > 0 || (mins !== 0 && mins !== 30)) {
        const nextMultiple = Math.ceil((mins + (secs > 0 ? 1 : 0)) / 30) * 30
        base.setMinutes(nextMultiple, 0, 0)
      }
      current = base > workStart ? base : workStart
    }

    while (true) {
      const slotEnd = addMinutes(current, duracionMinutos)

      // ✅ Condición de corte: el servicio debe terminar al cierre o antes
      if (slotEnd.getTime() > workEnd.getTime()) break

      // ✅ Verificar que no choca con ninguna cita ni descanso
      const isOccupied = allBlocked.some(
        occ => current < occ.fin && slotEnd > occ.inicio
      )

      if (!isOccupied) {
        // Formato limpio sin puntos ni espacios extra: "9:00 AM", "1:30 PM"
        const colStr = current.toLocaleString('en-US', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
          timeZone: 'America/Bogota',
        })

        slots.push({
          hora:                colStr,
          especialista_id:     esp.id,
          especialista_nombre: esp.nombre,
          fecha_inicio:        current.toISOString(),
          fecha_fin:           slotEnd.toISOString(),
        })
      }

      // Avanzar al siguiente slot
      current = addMinutes(current, paso)
    }
  }

  // Ordenar por hora de inicio
  return slots.sort((a, b) =>
    new Date(a.fecha_inicio).getTime() - new Date(b.fecha_inicio).getTime()
  )
}

export async function createAppointment(data: {
  cliente_id: string
  especialista_id: string
  servicio_id: string
  fecha_inicio: string
  fecha_fin: string
  valor_final?: number
  observaciones?: string
}): Promise<{ id: string } | null> {
  const supabase = await createAdminClient()

  // Verificar conflictos antes de insertar
  const { data: conflict } = await supabase
    .from('citas')
    .select('id')
    .eq('especialista_id', data.especialista_id)
    .in('estado', ['confirmada', 'en_proceso'])
    .or(
      `and(fecha_inicio.lt.${data.fecha_fin},fecha_fin.gt.${data.fecha_inicio})`
    )
    .limit(1)

  if (conflict && conflict.length > 0) {
    return null
  }

  const { data: cita, error } = await supabase
    .from('citas')
    .insert({ ...data, estado: 'confirmada' })
    .select('id')
    .single()

  if (error) {
    console.error('Error creating appointment:', error)
    return null
  }

  return cita
}
