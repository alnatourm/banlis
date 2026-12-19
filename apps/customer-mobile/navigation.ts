export function entryPage(account: string, generation: number) {
  return account ? 'restoring' : generation ? 'login' : 'intro'
}

export function addressBack(logged: boolean, confirmed: boolean) {
  if (confirmed) return 'home'
  return logged ? null : 'login'
}

export function afterLogin(confirmed: boolean, cartSize: number) {
  if (!confirmed) return 'address'
  return cartSize ? 'cart' : 'home'
}

export function loginDestination(current: string, verified: string, confirmed: boolean, cartSize: number) {
  return current === verified ? afterLogin(confirmed, cartSize) : null
}
