/* Shared author policy for the UI and local tests. Firestore rules enforce it on writes. */
((root, factory) => {
  const policy = factory();
  if (typeof module === 'object' && module.exports) module.exports = policy;
  else root.CinemaQuizPermissions = policy;
})(typeof window === 'object' ? window : globalThis, () => {
  function scope(account) { return account?.editScope ?? 'all'; }
  function canCreate(user) {
    return !!user && (user.admin || (user.editor && ['all', 'own'].includes(scope(user.permissions))));
  }
  function canEdit(user, quiz) {
    if (!user || !quiz) return false;
    if (user.admin) return true;
    if (!user.editor) return false;
    const access = scope(user.permissions);
    return access === 'all' || (access === 'own' && quiz.createdBy === user.uid) ||
      (access === 'selected' && Array.isArray(user.permissions?.quizIds) && user.permissions.quizIds.includes(quiz.id));
  }
  function prepare(input, existing, user) {
    if (existing ? !canEdit(user, existing) : !canCreate(user)) throw new Error('Нет права изменять эту викторину.');
    const result = { ...input };
    if (existing) {
      if (Object.hasOwn(existing, 'createdBy')) result.createdBy = existing.createdBy;
      else delete result.createdBy;
    } else result.createdBy = user.uid;
    return result;
  }
  return { scope, canCreate, canEdit, prepare };
});
