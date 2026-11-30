-- Tabla para fechas especiales de especialistas
-- Una fecha especial es una fecha donde la especialista trabaja con horario diferente
-- o no trabaja aunque normalmente sí lo haría ese día de la semana

CREATE TABLE IF NOT EXISTS fechas_especiales_especialista (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  especialista_id uuid NOT NULL REFERENCES especialistas(id) ON DELETE CASCADE,
  fecha           date NOT NULL,
  trabaja         boolean NOT NULL DEFAULT true,  -- false = no trabaja ese día
  hora_inicio     time,                            -- solo si trabaja = true
  hora_fin        time,                            -- solo si trabaja = true
  nota            text,
  created_at      timestamptz DEFAULT now(),
  UNIQUE (especialista_id, fecha)
);

ALTER TABLE fechas_especiales_especialista ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin all" ON fechas_especiales_especialista
  USING (true) WITH CHECK (true);
