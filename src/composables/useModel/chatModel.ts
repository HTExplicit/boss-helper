import type { ChatMessageProps } from '@nuxt/ui'
import type { ChatState, ChatStatus, UIMessage } from 'ai'
import { createIdGenerator } from 'ai'
import type { ShallowReactive } from 'vue'
import { ref, shallowReactive, shallowRef, triggerRef } from 'vue'

import type { WorkflowData } from '@/composables/useApplying/type'
import type { HelperContext } from '@/composables/useHelper'

const roles = ['system', 'user', 'assistant', 'boss', 'jd', 'filtering', 'greetings'] as const
export type MessageRole = (typeof roles)[number]

export interface Message extends ChatMessageProps {
  uiRole: MessageRole
}

export class VueChatState<UI_MESSAGE extends UIMessage> implements ChatState<UI_MESSAGE> {
  messagesRef: ShallowRef<UI_MESSAGE[]>
  statusRef = shallowRef<ChatStatus>('ready')
  errorRef = shallowRef<Error | undefined>(undefined)

  constructor(messages: UI_MESSAGE[] = []) {
    this.messagesRef = shallowRef(messages)
  }

  get messages(): UI_MESSAGE[] {
    return this.messagesRef.value
  }

  set messages(messages: UI_MESSAGE[]) {
    this.messagesRef.value = messages
  }

  get status(): ChatStatus {
    return this.statusRef.value
  }

  set status(status: ChatStatus) {
    this.statusRef.value = status
  }

  get error(): Error | undefined {
    return this.errorRef.value
  }

  set error(error: Error | undefined) {
    this.errorRef.value = error
  }

  pushMessage(message: UI_MESSAGE): void {
    this.messagesRef.value = [...this.messagesRef.value, message]
    triggerRef(this.messagesRef)
  }

  popMessage(): void {
    this.messagesRef.value = this.messagesRef.value.slice(0, -1)
    triggerRef(this.messagesRef)
  }

  replaceMessage(index: number, message: UI_MESSAGE): void {
    this.messagesRef.value[index] = { ...message }
    triggerRef(this.messagesRef)
  }

  snapshot<T>(value: T): T {
    return value
  }
}

export class ChatModel {
  states: ShallowReactive<Map<string, VueChatState<Message>>> = shallowReactive(new Map())
  jobs = ref<string[]>([])
  private readonly generateId: Record<MessageRole, () => string>

  constructor(public readonly ctx: HelperContext<any, any, any>) {
    this.generateId = roles.reduce(
      (result, role) => {
        result[role] = createIdGenerator({ prefix: role, size: 16 })
        return result
      },
      {} as Record<MessageRole, () => string>,
    )
  }

  private ensureState(data: WorkflowData<any, any>): VueChatState<Message> {
    if (!this.jobs.value.includes(data.jobData.key)) this.jobs.value.unshift(data.jobData.key)
    const existing = this.states.get(data.jobData.key)
    if (existing) return existing

    const state = new VueChatState<Message>()
    state.pushMessage({
      id: this.generateId.jd(),
      uiRole: 'jd',
      role: 'system',
      parts: [
        {
          type: 'text',
          text: `## ${data.jobData.jobName || data.jobData.positionName}\n### 薪资: ${data.jobData.salary || '面议'}\n### 公司: ${data.jobData.brand.name}\n### 地址: ${data.jobData.address || data.jobData.city || '未提供'}\n### 学历: ${data.jobData.degreeName}\n\n${data.jobData.jobDescription}`,
        },
      ],
      avatar: {
        src: data.jobData.brand.logo || data.jobData.boss.avatar,
        alt: data.jobData.brand.name || data.jobData.boss.name,
      },
    })
    this.states.set(data.jobData.key, state)
    return state
  }

  recordText(data: WorkflowData<any, any>, uiRole: MessageRole, text: string): void {
    this.ensureState(data).pushMessage({
      id: this.generateId[uiRole](),
      role: 'assistant',
      uiRole,
      parts: [{ type: 'text', text, state: 'done' }],
      side: 'right',
    })
  }
}
