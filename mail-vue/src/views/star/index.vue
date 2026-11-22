<template>
  <emailPaginatedList
    ref="scroll"
    type="star"
    :show-star="true"
    :allow-star="false"
    :cancel-success="cancelStar"
    :get-email-list="getEmailList"
    :email-delete="emailDelete"
    :star-add="starAdd"
    :star-cancel="starCancel"
    @jump="jumpContent"
  />
</template>

<script setup>
import { defineOptions, onMounted, ref } from "vue";
import emailPaginatedList from "@/components/email-paginated-list/index.vue";
import { emailDelete } from "@/request/email.js";
import { starAdd, starCancel, starList } from "@/request/star.js";
import { useEmailStore } from "@/store/email.js";
import router from "@/router/index.js";

defineOptions({
  name: 'star'
})

const scroll = ref(null);
const emailStore = useEmailStore();

function jumpContent(email) {
  emailStore.contentData.email = emailStore.toContentEmail(email);
  emailStore.contentData.delType = 'logic';
  // 星标邮件同样来自收件箱，打开即标已读，否则未读角标永远降不下来。
  emailStore.contentData.showUnread = true;
  emailStore.contentData.showStar = true;
  emailStore.contentData.showReply = true;
  router.push({ name: 'content', params: { mailbox: 'starred' } });
}

function getEmailList(page, size) {
  return emailStore.fetchList(full => starList(0, size, full, page));
}

function cancelStar(email) {
  emailStore.cancelStarEmailId = email.emailId;
  scroll.value?.deleteEmail([email.emailId]);
}

onMounted(() => {
  emailStore.starScroll = scroll;
});
</script>
