import { expect, test } from 'bun:test'
import { createCapabilityTestHarness } from '../helpers/capabilityHarness'
import { configurePublicOrigins, resetPublicOrigins } from '../../../server/auth/security'

test('dashboard domain returns the canonical configured origin or null', async () => {
  const h = await createCapabilityTestHarness()
  try {
    const cookie = await h.setupOwner()
    const requestDomain = () => h.cms('/admin/api/cms/dashboard/domain', {
      cookie,
      headers: { host: 'admin.example.test', 'x-forwarded-host': 'proxy.example.test' },
    })

    configurePublicOrigins(['https://public.example.test:8443/', 'https://alias.example.test'])
    const configured = await requestDomain()
    expect(configured.status).toBe(200)
    expect(await configured.json()).toEqual({ publicOrigin: 'https://public.example.test:8443' })

    resetPublicOrigins()
    const unconfigured = await requestDomain()
    expect(unconfigured.status).toBe(200)
    expect(await unconfigured.json()).toEqual({ publicOrigin: null })
  } finally {
    resetPublicOrigins()
    await h.cleanup()
  }
})
