module.exports = {
  onCertificateIssued(acedra, payload) {
    const code = String((payload && payload.verificationCode) || 'SAMPLE-CODE');
    const course = String((payload && payload.courseTitle) || 'Course');
    acedra.logger.info('Preparing credential event for ' + code);
    acedra.emitEvent('credential.webhook_dispatched', {
      verificationCode: code,
      courseTitle: course,
      includeGrade: Boolean(acedra.config.includeGrade),
    });
    return {
      dispatched: true,
      verificationCode: code,
      format: 'openbadges-v3-envelope',
    };
  },

  onEvent(acedra, payload) {
    return {
      acknowledged: true,
      pluginId: acedra.plugin.id,
      receivedKeys: Object.keys(payload || {}),
    };
  },
};
