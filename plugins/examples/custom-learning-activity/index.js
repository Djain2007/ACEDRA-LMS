module.exports = {
  onInstall(acedra) {
    acedra.logger.info('Custom Learning Activity installed for institution ' + acedra.plugin.institutionId);
    return { ready: true, activityType: 'guided_reflection' };
  },

  onEnable(acedra) {
    acedra.logger.info('Custom Learning Activity enabled at v' + acedra.plugin.version);
    return { enabled: true };
  },

  renderActivity(acedra, payload) {
    const minWords = Number(acedra.config.minWords || 50);
    const title = String((payload && payload.courseTitle) || 'Learning Checkpoint');
    acedra.emitEvent('custom_activity.rendered', { title, minWords });
    return {
      activityType: 'guided_reflection',
      promptTitle: 'Reflection Checkpoint: ' + title,
      minWords: minWords,
      showTimer: Boolean(acedra.config.showTimer !== false),
    };
  },
};
