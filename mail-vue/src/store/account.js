import { defineStore } from 'pinia'

export const useAccountStore = defineStore('account', {
    state: () => ({
        currentAccountId: 0,
        currentAccount: {},
        changeUserAccountName: '',
        // 侧栏加载到的普通发件账号（kind = 0），写信时按 accountId 反查发件身份。
        accounts: []
    }),
    actions: {
        openInitialMailbox(user) {
            const account = user.defaultInboxAccount || user.account
            this.currentAccount = account
            this.currentAccountId = account.accountId
        }
    }
})
