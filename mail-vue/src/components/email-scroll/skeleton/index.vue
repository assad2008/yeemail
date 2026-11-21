<template>
  <div v-for="item in rows" :key="item" style="background: var(--el-bg-color)">
    <div :class="'email-row ' + type">
      <el-checkbox disabled :class="props.type === 'all-email' ? 'all-email-checkbox' : 'checkbox'" />
      <div class="pc-star" v-if="showStar">
        <Icon style="color: var(--el-border-color)" icon="solar:star-line-duotone" width="17" height="17"/>
      </div>
      <div v-else class="star-spacer"></div>
      <div class="title title-column">
        <div class="email-sender">
          <div class="email-status" v-if="showStatus"></div>
          <div v-else></div>
          <span class="name">
            <span class="name-inner">
              <el-skeleton animated>
                <template #template>
                  <el-skeleton-item variant="text" class="name-skeleton"/>
                </template>
              </el-skeleton>
            </span>
          </span>
          <span class="phone-time">
            <el-skeleton animated>
              <template #template>
                <el-skeleton-item variant="text" style="width: 46px; height: 13px;"/>
              </template>
            </el-skeleton>
          </span>
        </div>
        <div class="email-body-col">
          <div class="email-text-skeleton">
            <el-skeleton animated>
              <template #template>
                <el-skeleton-item variant="text" class="text-skeleton-one"/>
                <el-skeleton-item variant="text" class="text-skeleton-two"/>
              </template>
            </el-skeleton>
          </div>
          <div class="user-info" v-if="showUserInfo">
            <div class="user">
              <el-skeleton animated>
                <template #template>
                  <el-skeleton-item variant="text" style="width: 160px; height: 12px;"/>
                </template>
              </el-skeleton>
            </div>
            <div class="account">
              <el-skeleton animated>
                <template #template>
                  <el-skeleton-item variant="text" style="width: 160px; height: 12px;"/>
                </template>
              </el-skeleton>
            </div>
          </div>
        </div>
      </div>
      <div class="email-right-skeleton" :style="showUserInfo ? 'align-self: flex-start; padding-top: 10px;' : ''">
        <el-skeleton animated>
          <template #template>
            <el-skeleton-item variant="text" style="width: 52px; margin-right: 16px; height: 13px;"/>
          </template>
        </el-skeleton>
      </div>
    </div>
  </div>
</template>

<script setup>
import { Icon } from "@iconify/vue";

const props = defineProps({
  rows: {
    type: Number,
    default: 1
  },
  showStar: {
    type: Boolean,
    default: true
  },
  accountShow: {
    type: Boolean,
    default: false
  },
  showStatus: {
    type: Boolean,
    default: false
  },
  showUserInfo: {
    type: Boolean,
    default: false
  },
  type: {
    type: String,
    default: ''
  }
})
</script>

<style scoped lang="scss">
.pc-star {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  margin-right: 8px;
}

.star-spacer {
  width: 6px;
}

:deep(.el-skeleton__item) {
  border-radius: 4px;
}

@media (max-width: 1366px) {
  .pc-star {
    display: none;
  }
}
</style>
