import { Router } from 'express';
import multer from 'multer';
import * as settingsController from './settings.controller.js';
import * as platformSettingsController from './platform-settings.controller.js';
import * as supportSettingsController from './support-settings.controller.js';
import * as messageTemplatesController from './message-templates.controller.js';
import * as emailIntegrationController from './integration-email.controller.js';
import * as storageIntegrationController from './integration-storage.controller.js';
import * as pushIntegrationController from './integration-push.controller.js';
import * as aiCallingPortalController from '../ai-calling-portal/ai-calling-portal.controller.js';
import * as systemHealthController from './system-health.controller.js';
import { authenticate, authorize } from '../../../core/auth.middleware.js';
import { requireTable, requirePage, requireSuperAdmin } from '../../../core/access.js';
import { ROLES } from '@exam-view/shared';

const router = Router();
const brandingUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
});

/** Public branding for login / landing (favicon + portal name) — no auth. */
router.get('/platform/branding', platformSettingsController.getPublicBranding);
/** Public deploy stage + version + release notes — no auth (shell chip / popup). */
router.get('/platform/release', platformSettingsController.getPlatformRelease);

router.use(authenticate);

/** All authenticated members can load the shared exam table config */
router.get('/exam-table-config', settingsController.getExamTableConfig);

/** Groups with the exams "configure" right publish Feature Builder + field schema for everyone */
router.put(
  '/exam-table-config',
  requireTable('exams', 'configure'),
  settingsController.putExamTableConfig,
);

/** Platform settings: everyone reads (name, banner); the Settings page right can change them */
router.get('/platform', platformSettingsController.getPlatformSettings);
router.put('/platform', requirePage('settings'), platformSettingsController.putPlatformSettings);
router.post('/platform/branding/signature', requireSuperAdmin, platformSettingsController.getBrandingUploadSignature);
router.post(
  '/platform/branding/local',
  requireSuperAdmin,
  brandingUpload.single('file'),
  platformSettingsController.putLocalBranding,
);
router.delete(
  '/platform/branding/local/:kind',
  requireSuperAdmin,
  platformSettingsController.deleteLocalBranding,
);

/** Help & Support content: everyone reads (Help modal); the Settings page right can change it */
router.get('/support', supportSettingsController.getSupportSettings);
router.put('/support', requirePage('settings'), supportSettingsController.putSupportSettings);

// Email templates: super admin only (they decide what every user receives)
router.get('/message-templates', requireSuperAdmin, messageTemplatesController.list);
router.put('/message-templates/:id', requireSuperAdmin, messageTemplatesController.save);
router.delete('/message-templates/:id', requireSuperAdmin, messageTemplatesController.reset);
router.post('/message-templates/:id/test', requireSuperAdmin, messageTemplatesController.sendTest);

/** Integrations (credentials): Super Admin only */
router.get('/integrations/email', requireSuperAdmin, emailIntegrationController.getEmail);
router.put('/integrations/email', requireSuperAdmin, emailIntegrationController.putEmail);
router.post('/integrations/email/test', requireSuperAdmin, emailIntegrationController.testEmail);
router.get('/integrations/storage', requireSuperAdmin, storageIntegrationController.getStorage);
router.put('/integrations/storage', requireSuperAdmin, storageIntegrationController.putStorage);
router.post('/integrations/storage/test', requireSuperAdmin, storageIntegrationController.testStorage);
router.get('/integrations/push', requireSuperAdmin, pushIntegrationController.getPush);
router.put('/integrations/push', requireSuperAdmin, pushIntegrationController.putPush);
router.post('/integrations/push/test', requireSuperAdmin, pushIntegrationController.testPush);

/** AI Calling → other portal: anyone signed in reads (no secret returned); Super Admin changes / pushes. */
router.get('/ai-calling-portal', aiCallingPortalController.getSettings);
router.put('/ai-calling-portal', requireSuperAdmin, aiCallingPortalController.putSettings);
router.post('/ai-calling-portal/push', requireSuperAdmin, aiCallingPortalController.pushNow);
router.post('/ai-calling-portal/pull', requireSuperAdmin, aiCallingPortalController.pullNow);

/** Table layout: shared org default for every user (admins publish). */
router.get('/table-layout/:tableId', settingsController.getTableLayout);
/** Legacy personal endpoints — kept for older clients; server resolve ignores user overrides. */
router.put('/table-layout/:tableId', settingsController.putUserTableLayout);
router.delete('/table-layout/:tableId', settingsController.deleteUserTableLayout);
router.put(
  '/table-layout/:tableId/default',
  authorize([ROLES.SUPER_ADMIN, ROLES.GLOBAL_ADMIN, ROLES.ADMIN]),
  settingsController.putOrgTableLayoutDefault,
);
/** Personal saved views per user + table (never affects org default). */
router.get('/table-views/:tableId', settingsController.getUserTableViews);
router.put('/table-views/:tableId', settingsController.putUserTableViews);

/** Super-admin System Health & live platform monitoring */
router.get('/system-health', requireSuperAdmin, systemHealthController.getSystemHealth);

export default router;
