import { Router } from 'express';
import * as groups from '../controllers/groupController.js';
import * as members from '../controllers/memberController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { loadMembership, requirePermission } from '../middleware/groupMiddleware.js';
import { validate } from '../middleware/validateMiddleware.js';
import { joinLimiter, memberAddLimiter } from '../middleware/rateLimit.js';
import { createGroupSchema, updateGroupSchema } from '../validators/groupValidators.js';
import {
  joinGroupSchema,
  regenerateInviteSchema,
  addMemberSchema,
  setRoleSchema,
} from '../validators/memberValidators.js';
import * as balances from '../controllers/balanceController.js';

const router = Router();

router.use(requireAuth);

router.get('/', groups.listGroups);
router.post('/', validate(createGroupSchema), groups.createGroup);
router.post('/join', joinLimiter, validate(joinGroupSchema), members.joinGroup);


router.get('/:id', loadMembership, requirePermission('group:view'), groups.getGroup);
router.put('/:id', loadMembership, requirePermission('group:edit'), validate(updateGroupSchema), groups.updateGroup);
router.delete('/:id', loadMembership, requirePermission('group:delete'), groups.deleteGroup);
router.get('/:id/balances', loadMembership, requirePermission('group:view'), balances.getGroupBalances);
router.get('/:id/simplified-settlements', loadMembership, requirePermission('group:view'), balances.getSimplifiedSettlements);

router.post(
  '/:id/invite/regenerate',
  loadMembership,
  requirePermission('invite:manage'),
  validate(regenerateInviteSchema),
  members.regenerateInvite
);
router.post('/:id/leave', loadMembership, requirePermission('group:leave'), members.leaveGroup);

router.post(
  '/:id/members',
  memberAddLimiter,
  loadMembership,
  requirePermission('member:add'),
  validate(addMemberSchema),
  members.addMember
);
router.put(
  '/:id/members/:userId',
  loadMembership,
  requirePermission('member:set-role'),
  validate(setRoleSchema),
  members.setRole
);
router.delete('/:id/members/:userId', loadMembership, requirePermission('member:remove'), members.removeMember);

export default router;