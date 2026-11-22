import Dexie from "dexie";
import {useUserStore} from "@/store/user.js"
import { watch, shallowRef } from "vue";

const userStore = useUserStore();


let db =  shallowRef({})

function createDB() {
    db.value = new Dexie(userStore.user.email || 'anonymous');
    db.value.version(1).stores({
        draft: '++draftId,createTime',
        att: 'draftId'
    })
    // 撤销发送：待发送邮件暂存，关掉页面后下次打开会补发。
    db.value.version(2).stores({
        draft: '++draftId,createTime',
        att: 'draftId',
        pending: '++id, dueAt'
    })
}

createDB()

watch(() => userStore.user.email,() => createDB())

export default db;
