import {
  getCompanyDedupeId,
  getHrDedupeId,
  rememberDedupeId,
  TaskRegistry,
  taskResult,
} from '@/composables/useApplying/handles'
import { recordConfirmedDelivery } from '@/composables/useApplying/safety'
import { defineTaskHandler, defineTaskWorkflow } from '@/composables/useApplying/type'
import { scoreItOperationsJob } from '@/domain/job-relevance'

import { BossHelperCtx } from '.'
import { getBossData, sameCompanyKey, sameHrKey, sendPublishReq } from './requests'
import { BossZpJobItemData, BossZpDetailData, BossZpBossData } from './types'

export type BoosJobData = {
  jobitem: BossZpJobItemData
  detail: BossZpDetailData
  boss: BossZpBossData
}

const tasks = new TaskRegistry<BossHelperCtx, BoosJobData>()

export const bossWorkflow = defineTaskWorkflow<BossHelperCtx, BoosJobData>(
  defineTaskHandler(
    '已沟通',
    async () => {
      return async (_, { rawData }) => {
        if (rawData.jobitem.contact) {
          return taskResult.skip('已沟通')
        }
      }
    },
    {
      desc: '已沟通过滤',
    },
  ), // 已沟通过滤
  tasks.SameCompanyFilter(), // 相同公司过滤
  tasks.SameHrFilter(), // 相同hr过滤
  defineTaskHandler('IT运维相关性', (ctx) => {
    if (!ctx.helper.conf.formData.itOperationsFilter.value) return
    return async (_, { jobData }) => {
      const result = scoreItOperationsJob({
        jobName: jobData.jobName,
        skills: jobData.skills,
        industry: jobData.brand.industry,
      })
      if (!result.relevant) {
        return taskResult.skip(
          `IT运维相关性不足 (${result.score})${result.negativeSignals.length ? `: ${result.negativeSignals.join('、')}` : ''}`,
        )
      }
    }
  }),
  tasks.jobTitle(), // 岗位名筛选
  tasks.company(), // 公司名筛选
  tasks.salaryRange(), // 薪资筛选
  tasks.companySizeRange(), // 公司规模筛选
  tasks.goldHunterFilter(), // 猎头过滤
  defineTaskHandler(
    '岗位详情获取',
    () => async (ctx, job) => {
      await ctx.helper.onJobCardClick(job.jobData.key)
    },
    {
      state: 'request',
      stateMsg: '获取岗位详情',
    },
  ), // 获取岗位详情
  tasks.activityFilter({ deps: ['岗位详情获取'] }), // 活跃度过滤
  tasks.hrPosition({ deps: ['岗位详情获取'] }), // Hr职位筛选
  tasks.jobAddress({ deps: ['岗位详情获取'] }), // 工作地址筛选
  tasks.jobFriendStatus({ deps: ['岗位详情获取'] }), // 好友状态过滤
  tasks.jobContent({ deps: ['岗位详情获取'] }), // 工作内容筛选

  defineTaskHandler(
    '金牌面试官',
    (ctx) => {
      if (!ctx.helper.conf.formData.bossGoldMedalHr.value) {
        return
      }
      return async (_, { rawData }) => {
        if (
          String(rawData.detail.bossInfo.avatarStickerUrl ?? '').includes(
            '492b4ca74ee6ee7bfecf8d0d363780c68ad8b582857d894c8eae833b21840fb6',
          )
        ) {
          return taskResult.skip('金牌HR')
        }
      }
    },
    { deps: ['岗位详情获取'] },
  ), // 金牌面试官过滤

  tasks.amap({ deps: ['岗位详情获取'] }), // 高德地图
  tasks.aiFiltering({ deps: ['岗位详情获取'] }), // AI过滤

  defineTaskHandler('岗位投递', () => async (ctx, { jobData, rawData }) => {
    const publishResult = await sendPublishReq({
      securityId: rawData.jobitem.securityId,
      encryptJobId: rawData.jobitem.encryptJobId,
      lid: rawData.jobitem.lid,
    })
    if (!publishResult.deliveryConfirmed) {
      return taskResult.skip(publishResult.message || '平台沟通提醒已确认，继续下一岗位')
    }
    recordConfirmedDelivery(ctx.helper.statistics.todayData)
    try {
      if (ctx.helper.conf.formData.sameCompanyFilter.value) {
        await rememberDedupeId(sameCompanyKey, ctx.helper.uid, getCompanyDedupeId(jobData))
      }
      if (ctx.helper.conf.formData.sameHrFilter.value) {
        await rememberDedupeId(sameHrKey, ctx.helper.uid, getHrDedupeId(jobData))
      }
    } catch (error) {
      logger.error('投递成功，但去重记录保存失败', error)
    }
    return {
      status: 'success',
      msg: '投递成功',
    }
  }), // 投递

  defineTaskHandler('Boss信息获取', () => async (ctx, { rawData }) => {
    // await sendPublishReq({
    //   securityId: rawData.jobitem.securityId,
    //   encryptJobId: rawData.jobitem.encryptJobId,
    // })
    logger.info('获取Boss信息', {
      securityId: rawData.jobitem.securityId,
      encryptJobId: rawData.jobitem.encryptJobId,
    })
    const bossData = await getBossData({
      securityId: rawData.jobitem.securityId,
      encryptBossId: rawData.jobitem.encryptBossId,
    })
    rawData.boss = bossData
  }), // Boss信息获取

  tasks.customGreeting({ deps: ['岗位详情获取', '岗位投递', 'Boss信息获取'] }), // 自定义招呼语
  tasks.aiGreeting({ deps: ['岗位详情获取', '岗位投递', 'Boss信息获取'] }), // AI招呼语
)
