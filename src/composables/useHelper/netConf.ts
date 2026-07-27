import { counter } from '@/message'
import {
  loadNetConf,
  type NetConf,
  type NotificationAlert,
  type NotificationNotification,
} from '@/services/netConf'

export type { NetConf, NotificationAlert, NotificationNotification } from '@/services/netConf'
const netNotificationMap = new Map<string, boolean>()

async function netNotification(
  item: NotificationAlert | NotificationNotification,
  now: number = 0,
) {
  if (now !== 0 && now < (await counter.storageGet(`local:netConf-${item.key}`, 0))) {
    return
  }
  const toast = useToast()
  if (netNotificationMap.has(item.key)) {
    return
  }
  netNotificationMap.set(item.key, true)
  if (item.type === 'notification') {
    void toast.add({
      ...item.data,
      duration: 0,
      'onUpdate:open': () => {
        void counter.storageSet(
          `local:netConf-${item.key}`,
          now + (item.data.duration ?? 86400) * 1000,
        )
      },
      onClick() {
        if (item.data.url) window.open(item.data.url)
      },
    })
  }
}

export async function initNetConf() {
  const data = await loadNetConf()
  const now = Date.now()
  for (const item of data.notification) {
    void netNotification(item, now)
  }
  return data
}
