import { useEffect, useState, type ReactNode } from 'react'
import { Type } from '@sinclair/typebox'
import { apiRequest } from '@core/http'
import { TextPresetSchema } from '@core/framework-schema'
import { STANDARD_TEXT_PRESETS } from '@core/framework/textPresets'
import { getErrorMessage } from '@core/utils/errorMessage'

import { BodyPresets } from './bodyPresetsContext'
const schema = Type.Object({ presets: Type.Array(TextPresetSchema) })

export function TextPresetProvider({ children, onError }: { children: ReactNode; onError: (message: string) => void }) {
  const [presets, setPresets] = useState(STANDARD_TEXT_PRESETS)
  useEffect(() => {
    const controller = new AbortController()
    void apiRequest('/admin/api/cms/text-presets', { schema, signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setPresets(result.presets)
    }).catch(error => {
      if (!controller.signal.aborted) onError(getErrorMessage(error, 'Could not load text presets'))
    })
    return () => controller.abort()
  }, [onError])
  return <BodyPresets.Provider value={presets}>{children}</BodyPresets.Provider>
}
