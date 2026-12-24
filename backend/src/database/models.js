/**
 * Central model registry. Every Sequelize model is imported here and all associations
 * are declared in one place so the full data model can be reviewed at a glance.
 */
import { sequelize } from './connection.js';
import { User } from '../modules/users/user.model.js';
import { ApiToken } from '../modules/auth/api-token.model.js';
import { UserSession } from '../modules/auth/user-session.model.js';
import { ScimToken } from '../modules/scim/scim-token.model.js';
import { WebhookEndpoint } from '../modules/webhooks/webhook.model.js';
import { EmbedApp } from '../modules/embed/embed-app.model.js';
import { Project } from '../modules/projects/project.model.js';
import { ProjectMember } from '../modules/projects/project-member.model.js';
import { Status } from '../modules/statuses/status.model.js';
import { WorkflowTransitionRule } from '../modules/workflow-transitions/workflow-transition.model.js';
import { Label } from '../modules/labels/label.model.js';
import { Component } from '../modules/components/component.model.js';
import { CustomField, IssueCustomFieldValue } from '../modules/custom-fields/custom-field.model.js';
import { Issue } from '../modules/issues/issue.model.js';
import { IssueExternalLink } from '../modules/issues/issue-external-link.model.js';
import { IssueLabel, IssueLink, IssueWatcher } from '../modules/issues/issue-relations.model.js';
import { IssueAffectedVersion, IssueFixVersion, Version } from '../modules/versions/version.model.js';
import { Sprint } from '../modules/sprints/sprint.model.js';
import { Comment, CommentReaction } from '../modules/comments/comment.model.js';
import { Attachment } from '../modules/attachments/attachment.model.js';
import { WorkLog } from '../modules/worklogs/worklog.model.js';
import { WorkTimer } from '../modules/worklogs/work-timer.model.js';
import { Activity } from '../modules/activity/activity.model.js';
import { Notification } from '../modules/notifications/notification.model.js';
import { AutomationRule } from '../modules/automations/automation-rule.model.js';
import { IssueTemplate } from '../modules/templates/issue-template.model.js';
import { RecurringTask } from '../modules/recurring-tasks/recurring-task.model.js';
import { SavedFilter } from '../modules/saved-filters/saved-filter.model.js';
import { WorkspaceSetting } from '../modules/workspace/workspace-setting.model.js';
import { WorkspaceAuditLog } from '../modules/workspace/workspace-audit-log.model.js';
import { ChatFile, ChatMessage, ChatMessageIssue, ChatReaction } from '../modules/chat/chat.model.js';
import { StandupUpdate } from '../modules/standups/standup.model.js';
import { Organization, OrganizationMember } from '../modules/organizations/organization.model.js';
import { OrganizationRole } from '../modules/organizations/organization-role.model.js';
import { Plan } from '../modules/plans/plan.model.js';
import { Department, Team, TeamMember } from '../modules/departments/department.model.js';
import { SecretSantaGame, SecretSantaParticipant, SecretSantaSeason } from '../modules/secret-santa/secret-santa.model.js';
import { CalendarEvent } from '../modules/calendar/calendar-event.model.js';
import { CalendarConnection, MeetingCalendarLink } from '../modules/calendar/calendar-connection.model.js';
import { SupportMessage } from '../modules/support/support-message.model.js';
import {
  Conversation,
  ConversationApproval,
  ConversationDoc,
  ConversationHiddenMessage,
  ConversationMember,
  ConversationFile,
  ConversationMessage,
  ConversationMessageRevision,
  ConversationPoll,
  ConversationReaction,
  ConversationSavedMessage,
} from '../modules/messages/conversation.model.js';
import { Channel, ChannelMember } from '../modules/messages/channel.model.js';
import {
  Meeting,
  MeetingAttendance,
  MeetingChatMessage,
  MeetingFile,
  MeetingParticipant,
  MeetingPoll,
  MeetingQuestion,
  MeetingSearchChunk,
  MeetingRecording,
  MeetingTranscriptLine,
  MeetingUpdate,
} from '../modules/meetings/meeting.model.js';
import { PushSubscription } from '../modules/push/push-subscription.model.js';
import { Goal, KeyResult, KeyResultCheckIn, KeyResultLink } from '../modules/goals/goal.model.js';
import { WikiFile, WikiPage, WikiPageRevision } from '../modules/wiki/wiki.model.js';
import { ShowcasePortrait } from '../modules/marketing/showcase.model.js';
import { ShareLink } from '../modules/shares/share.model.js';
import { IntakeForm, IntakeSubmission } from '../modules/intake/intake.model.js';
import {
  AttendancePeriod,
  AttendanceRecord,
  AttendanceRegularization,
  HrSetting,
  LeaveRequest,
  OrgHoliday,
} from '../modules/attendance/attendance.model.js';
import { Timesheet } from '../modules/timesheets/timesheet.model.js';

const cascade = { onDelete: 'CASCADE' };

// Organization structure: departments → teams → members
Organization.hasMany(Department, { as: 'departments', foreignKey: 'organizationId', ...cascade });
Department.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
Department.belongsTo(User, { as: 'head', foreignKey: 'headId', onDelete: 'SET NULL' });
Department.hasMany(Team, { as: 'teams', foreignKey: 'departmentId', ...cascade });
Team.belongsTo(Department, { as: 'department', foreignKey: 'departmentId' });
Team.belongsTo(User, { as: 'lead', foreignKey: 'leadId', onDelete: 'SET NULL' });
Team.belongsToMany(User, { through: TeamMember, as: 'members', foreignKey: 'teamId', otherKey: 'userId' });
User.belongsToMany(Team, { through: TeamMember, as: 'teams', foreignKey: 'userId', otherKey: 'teamId' });
Team.hasMany(TeamMember, { as: 'memberships', foreignKey: 'teamId', ...cascade });
Organization.hasMany(SecretSantaSeason, { as: 'secretSantaSeasons', foreignKey: 'organizationId', ...cascade });
SecretSantaSeason.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
SecretSantaSeason.belongsTo(User, { as: 'scheduledBy', foreignKey: 'scheduledById', onDelete: 'SET NULL' });
CalendarEvent.belongsTo(SecretSantaSeason, { as: 'secretSantaSeason', foreignKey: 'secretSantaSeasonId', constraints: false });
SecretSantaSeason.hasMany(CalendarEvent, { as: 'calendarEvents', foreignKey: 'secretSantaSeasonId', constraints: false });
Organization.hasMany(SecretSantaGame, { as: 'secretSantaGames', foreignKey: 'organizationId', ...cascade });
SecretSantaGame.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
Team.hasMany(SecretSantaGame, { as: 'secretSantaGames', foreignKey: 'teamId', ...cascade });
SecretSantaGame.belongsTo(Team, { as: 'team', foreignKey: 'teamId' });
SecretSantaGame.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });
SecretSantaGame.hasMany(SecretSantaParticipant, { as: 'participants', foreignKey: 'gameId', ...cascade });
SecretSantaParticipant.belongsTo(SecretSantaGame, { as: 'game', foreignKey: 'gameId' });
SecretSantaParticipant.belongsTo(User, { as: 'user', foreignKey: 'userId' });
SecretSantaParticipant.belongsTo(User, { as: 'assigned', foreignKey: 'assignedUserId', onDelete: 'SET NULL' });
// Teams own projects (and their tasks); cleared in code when a team or its department is deleted.
Team.hasMany(Project, { as: 'projects', foreignKey: 'teamId', constraints: false });
Project.belongsTo(Team, { as: 'team', foreignKey: 'teamId', constraints: false });

// Plans: what each organization may use (no database constraint, so plans can be edited freely)
Organization.belongsTo(Plan, { as: 'plan', foreignKey: 'planId', constraints: false });
Plan.hasMany(Organization, { as: 'organizations', foreignKey: 'planId', constraints: false });

// Organizations: every person, project and setting belongs to one
Organization.hasMany(OrganizationMember, { as: 'memberships', foreignKey: 'organizationId', ...cascade });
User.hasMany(OrganizationMember, { as: 'organizationMemberships', foreignKey: 'userId', ...cascade });
OrganizationMember.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
OrganizationMember.belongsTo(User, { as: 'user', foreignKey: 'userId' });
Organization.hasMany(OrganizationRole, { as: 'roles', foreignKey: 'organizationId', ...cascade });
OrganizationRole.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
OrganizationMember.belongsTo(OrganizationRole, { as: 'customRole', foreignKey: 'customRoleId', onDelete: 'SET NULL' });
OrganizationRole.hasMany(OrganizationMember, { as: 'members', foreignKey: 'customRoleId', constraints: false });
Organization.hasMany(Project, { as: 'projects', foreignKey: 'organizationId', ...cascade });
Project.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });

// Public guest share links for boards and issues
Organization.hasMany(ShareLink, { as: 'shareLinks', foreignKey: 'organizationId', ...cascade });
ShareLink.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
Project.hasMany(ShareLink, { as: 'shareLinks', foreignKey: 'projectId', ...cascade });
ShareLink.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
Issue.hasMany(ShareLink, { as: 'shareLinks', foreignKey: 'issueId', ...cascade });
ShareLink.belongsTo(Issue, { as: 'issue', foreignKey: 'issueId' });
ShareLink.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });

// Public intake / request forms
Organization.hasMany(IntakeForm, { as: 'intakeForms', foreignKey: 'organizationId', ...cascade });
IntakeForm.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
Project.hasMany(IntakeForm, { as: 'intakeForms', foreignKey: 'projectId', ...cascade });
IntakeForm.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
IntakeForm.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });
IntakeForm.hasMany(IntakeSubmission, { as: 'submissions', foreignKey: 'intakeFormId', ...cascade });
IntakeSubmission.belongsTo(IntakeForm, { as: 'intakeForm', foreignKey: 'intakeFormId' });
Project.hasMany(IntakeSubmission, { as: 'intakeSubmissions', foreignKey: 'projectId', ...cascade });
IntakeSubmission.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
Issue.hasOne(IntakeSubmission, { as: 'intakeSubmission', foreignKey: 'issueId', ...cascade });
IntakeSubmission.belongsTo(Issue, { as: 'issue', foreignKey: 'issueId' });
IntakeSubmission.belongsTo(User, { as: 'reviewedBy', foreignKey: 'reviewedById', onDelete: 'SET NULL' });

// Users & projects
User.hasMany(ProjectMember, { as: 'memberships', foreignKey: 'userId', ...cascade });
Project.hasMany(ProjectMember, { as: 'memberships', foreignKey: 'projectId', ...cascade });
ProjectMember.belongsTo(User, { as: 'user', foreignKey: 'userId' });
ProjectMember.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
Project.belongsTo(User, { as: 'lead', foreignKey: 'leadId', onDelete: 'SET NULL' });

// Workflow configuration
Project.hasMany(Status, { as: 'statuses', foreignKey: 'projectId', ...cascade });
Status.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
Project.hasMany(WorkflowTransitionRule, { as: 'workflowTransitions', foreignKey: 'projectId', ...cascade });
WorkflowTransitionRule.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
WorkflowTransitionRule.belongsTo(Status, { as: 'fromStatus', foreignKey: 'fromStatusId', ...cascade });
Project.hasMany(Label, { as: 'labels', foreignKey: 'projectId', ...cascade });
Label.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
Project.hasMany(Component, { as: 'components', foreignKey: 'projectId', ...cascade });
Component.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
Project.hasMany(Version, { as: 'versions', foreignKey: 'projectId', ...cascade });
Version.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
Project.hasMany(CustomField, { as: 'customFields', foreignKey: 'projectId', ...cascade });
CustomField.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
Issue.hasMany(IssueCustomFieldValue, { as: 'customFieldValues', foreignKey: 'issueId', ...cascade });
IssueCustomFieldValue.belongsTo(Issue, { as: 'issue', foreignKey: 'issueId' });
CustomField.hasMany(IssueCustomFieldValue, { as: 'values', foreignKey: 'fieldId', ...cascade });
IssueCustomFieldValue.belongsTo(CustomField, { as: 'field', foreignKey: 'fieldId' });

// Sprints
Project.hasMany(Sprint, { as: 'sprints', foreignKey: 'projectId', ...cascade });
Sprint.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });

// Issues
Project.hasMany(Issue, { as: 'issues', foreignKey: 'projectId', ...cascade });
Issue.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
Issue.belongsTo(Status, { as: 'status', foreignKey: 'statusId' });
Status.hasMany(Issue, { as: 'issues', foreignKey: 'statusId' });
Issue.belongsTo(Sprint, { as: 'sprint', foreignKey: 'sprintId', onDelete: 'SET NULL' });
Sprint.hasMany(Issue, { as: 'issues', foreignKey: 'sprintId' });
Issue.belongsTo(Component, { as: 'component', foreignKey: 'componentId', onDelete: 'SET NULL' });
Component.hasMany(Issue, { as: 'issues', foreignKey: 'componentId' });
Issue.belongsTo(User, { as: 'assignee', foreignKey: 'assigneeId', onDelete: 'SET NULL' });
Issue.belongsTo(User, { as: 'reporter', foreignKey: 'reporterId', onDelete: 'SET NULL' });
Issue.belongsTo(Issue, { as: 'parent', foreignKey: 'parentId', ...cascade });
Issue.hasMany(Issue, { as: 'subtasks', foreignKey: 'parentId', ...cascade });

Issue.belongsToMany(Label, { through: IssueLabel, as: 'labels', foreignKey: 'issueId', otherKey: 'labelId' });
Label.belongsToMany(Issue, { through: IssueLabel, as: 'issues', foreignKey: 'labelId', otherKey: 'issueId' });
Issue.belongsToMany(Version, { through: IssueFixVersion, as: 'fixVersions', foreignKey: 'issueId', otherKey: 'versionId' });
Version.belongsToMany(Issue, { through: IssueFixVersion, as: 'fixIssues', foreignKey: 'versionId', otherKey: 'issueId' });
Issue.belongsToMany(Version, {
  through: IssueAffectedVersion,
  as: 'affectedVersions',
  foreignKey: 'issueId',
  otherKey: 'versionId',
});
Version.belongsToMany(Issue, {
  through: IssueAffectedVersion,
  as: 'affectedIssues',
  foreignKey: 'versionId',
  otherKey: 'issueId',
});
Issue.belongsToMany(User, { through: IssueWatcher, as: 'watchers', foreignKey: 'issueId', otherKey: 'userId' });
User.belongsToMany(Issue, { through: IssueWatcher, as: 'watchedIssues', foreignKey: 'userId', otherKey: 'issueId' });

Issue.hasMany(IssueLink, { as: 'outwardLinks', foreignKey: 'sourceIssueId', ...cascade });
Issue.hasMany(IssueLink, { as: 'inwardLinks', foreignKey: 'targetIssueId', ...cascade });
IssueLink.belongsTo(Issue, { as: 'sourceIssue', foreignKey: 'sourceIssueId' });
IssueLink.belongsTo(Issue, { as: 'targetIssue', foreignKey: 'targetIssueId' });

Issue.hasMany(IssueExternalLink, { as: 'externalLinks', foreignKey: 'issueId', ...cascade });
IssueExternalLink.belongsTo(Issue, { as: 'issue', foreignKey: 'issueId' });
IssueExternalLink.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });

// Collaboration
Issue.hasMany(Comment, { as: 'comments', foreignKey: 'issueId', ...cascade });
Comment.belongsTo(Issue, { as: 'issue', foreignKey: 'issueId' });
Comment.belongsTo(User, { as: 'author', foreignKey: 'authorId', onDelete: 'SET NULL' });
Comment.belongsTo(Comment, { as: 'parent', foreignKey: 'parentId', constraints: false });
Comment.hasMany(Comment, { as: 'replies', foreignKey: 'parentId', constraints: false });
Comment.hasMany(CommentReaction, { as: 'reactionRows', foreignKey: 'commentId', ...cascade });
CommentReaction.belongsTo(Comment, { as: 'comment', foreignKey: 'commentId' });
CommentReaction.belongsTo(User, { as: 'user', foreignKey: 'userId', ...cascade });

Issue.hasMany(Attachment, { as: 'attachments', foreignKey: 'issueId', ...cascade });
Attachment.belongsTo(Issue, { as: 'issue', foreignKey: 'issueId' });
Attachment.belongsTo(User, { as: 'uploader', foreignKey: 'uploaderId', onDelete: 'SET NULL' });
Comment.hasMany(Attachment, { as: 'attachments', foreignKey: 'commentId', constraints: false });
Attachment.belongsTo(Comment, { as: 'comment', foreignKey: 'commentId', constraints: false });

Issue.hasMany(WorkLog, { as: 'workLogs', foreignKey: 'issueId', ...cascade });
WorkLog.belongsTo(Issue, { as: 'issue', foreignKey: 'issueId' });
WorkLog.belongsTo(User, { as: 'user', foreignKey: 'userId', onDelete: 'SET NULL' });
Issue.hasMany(WorkTimer, { as: 'workTimers', foreignKey: 'issueId', ...cascade });
WorkTimer.belongsTo(Issue, { as: 'issue', foreignKey: 'issueId' });
WorkTimer.belongsTo(User, { as: 'user', foreignKey: 'userId', ...cascade });
Organization.hasMany(WorkTimer, { as: 'workTimers', foreignKey: 'organizationId', ...cascade });
WorkTimer.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });

// Audit trail & inbox
Project.hasMany(Activity, { as: 'activities', foreignKey: 'projectId', ...cascade });
Issue.hasMany(Activity, { as: 'activities', foreignKey: 'issueId', ...cascade });
Activity.belongsTo(Issue, { as: 'issue', foreignKey: 'issueId' });
Activity.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
Activity.belongsTo(User, { as: 'actor', foreignKey: 'actorId', onDelete: 'SET NULL' });

User.hasMany(Notification, { as: 'notifications', foreignKey: 'userId', ...cascade });
Notification.belongsTo(User, { as: 'actor', foreignKey: 'actorId', onDelete: 'SET NULL' });
Notification.belongsTo(Issue, { as: 'issue', foreignKey: 'issueId', ...cascade });
Notification.belongsTo(Project, { as: 'project', foreignKey: 'projectId', ...cascade });

// Productivity: automation, templates, recurring work, saved filters
Project.hasMany(AutomationRule, { as: 'automationRules', foreignKey: 'projectId', ...cascade });
AutomationRule.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
AutomationRule.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });

Project.hasMany(IssueTemplate, { as: 'templates', foreignKey: 'projectId', ...cascade });
IssueTemplate.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });

Project.hasMany(RecurringTask, { as: 'recurringTasks', foreignKey: 'projectId', ...cascade });
RecurringTask.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
RecurringTask.belongsTo(User, { as: 'assignee', foreignKey: 'assigneeId', onDelete: 'SET NULL' });

User.hasMany(SavedFilter, { as: 'savedFilters', foreignKey: 'userId', ...cascade });
SavedFilter.belongsTo(Project, { as: 'project', foreignKey: 'projectId', ...cascade });

// Team chat & daily standups
Project.hasMany(ChatMessage, { as: 'chatMessages', foreignKey: 'projectId', ...cascade });
ChatMessage.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
ChatMessage.belongsTo(User, { as: 'author', foreignKey: 'authorId', onDelete: 'SET NULL' });
ChatMessage.belongsTo(ChatMessage, { as: 'parent', foreignKey: 'parentId', constraints: false });
ChatMessage.hasMany(ChatMessage, { as: 'replies', foreignKey: 'parentId', constraints: false });
ChatMessage.belongsToMany(Issue, { through: ChatMessageIssue, as: 'issues', foreignKey: 'messageId', otherKey: 'issueId' });
Issue.belongsToMany(ChatMessage, { through: ChatMessageIssue, as: 'chatMessages', foreignKey: 'issueId', otherKey: 'messageId' });
ChatMessage.hasMany(ChatReaction, { as: 'reactions', foreignKey: 'messageId', ...cascade });
ChatReaction.belongsTo(User, { as: 'user', foreignKey: 'userId', ...cascade });
ChatMessage.hasMany(ChatFile, { as: 'files', foreignKey: 'messageId', constraints: false });
Project.hasMany(ChatFile, { as: 'chatFiles', foreignKey: 'projectId', ...cascade });
ChatFile.belongsTo(User, { as: 'uploader', foreignKey: 'uploaderId', onDelete: 'SET NULL' });
ChatFile.belongsTo(ChatMessage, { as: 'message', foreignKey: 'messageId', constraints: false });

Project.hasMany(StandupUpdate, { as: 'standupUpdates', foreignKey: 'projectId', ...cascade });
User.hasMany(StandupUpdate, { as: 'standupUpdates', foreignKey: 'userId', ...cascade });
StandupUpdate.belongsTo(User, { as: 'user', foreignKey: 'userId' });
StandupUpdate.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });

// Personal calendar: private to its owner; deleting a linked project keeps its events (the link just stops resolving)
Organization.hasMany(CalendarEvent, { as: 'calendarEvents', foreignKey: 'organizationId', ...cascade });
User.hasMany(CalendarEvent, { as: 'calendarEvents', foreignKey: 'ownerId', ...cascade });
CalendarEvent.belongsTo(User, { as: 'owner', foreignKey: 'ownerId' });
CalendarEvent.belongsTo(Project, { as: 'project', foreignKey: 'projectId', constraints: false });
CalendarEvent.belongsTo(Issue, { as: 'issue', foreignKey: 'issueId', constraints: false });
Issue.hasMany(CalendarEvent, { as: 'calendarEvents', foreignKey: 'issueId', constraints: false });

// Support chat between the super admin and each organization's admins
Organization.hasMany(SupportMessage, { as: 'supportMessages', foreignKey: 'organizationId', ...cascade });
SupportMessage.belongsTo(User, { as: 'author', foreignKey: 'authorId', onDelete: 'SET NULL' });

// Direct messages and team/department chats inside an organization
Organization.hasMany(Conversation, { as: 'conversations', foreignKey: 'organizationId', ...cascade });
Conversation.hasMany(ConversationMember, { as: 'members', foreignKey: 'conversationId', ...cascade });
Conversation.hasMany(ConversationMessage, { as: 'messages', foreignKey: 'conversationId', ...cascade });
ConversationMember.belongsTo(User, { as: 'user', foreignKey: 'userId', ...cascade });
ConversationMessage.belongsTo(User, { as: 'author', foreignKey: 'authorId', onDelete: 'SET NULL' });
ConversationMessage.hasMany(ConversationHiddenMessage, { as: 'hides', foreignKey: 'messageId', ...cascade });
User.hasMany(ConversationHiddenMessage, { as: 'hiddenMessages', foreignKey: 'userId', ...cascade });
ConversationMessage.hasMany(ConversationReaction, { as: 'reactions', foreignKey: 'messageId', ...cascade });
User.hasMany(ConversationReaction, { as: 'reactions', foreignKey: 'userId', ...cascade });
ConversationMessage.hasMany(ConversationMessageRevision, { as: 'revisions', foreignKey: 'messageId', ...cascade });
ConversationMessageRevision.belongsTo(User, { as: 'editor', foreignKey: 'editorId', onDelete: 'SET NULL' });
Conversation.hasMany(ConversationDoc, { as: 'docs', foreignKey: 'conversationId', ...cascade });
ConversationDoc.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });
ConversationDoc.belongsTo(User, { as: 'updatedBy', foreignKey: 'updatedById', onDelete: 'SET NULL' });
ConversationMessage.hasOne(ConversationPoll, { as: 'poll', foreignKey: 'messageId', ...cascade });
ConversationPoll.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });
ConversationMessage.hasOne(ConversationApproval, { as: 'approval', foreignKey: 'messageId', ...cascade });
ConversationApproval.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });
Conversation.hasMany(ConversationFile, { as: 'files', foreignKey: 'conversationId', ...cascade });
ConversationFile.belongsTo(User, { as: 'uploader', foreignKey: 'uploaderId', onDelete: 'SET NULL' });
ConversationFile.belongsTo(ConversationMessage, { as: 'message', foreignKey: 'messageId', constraints: false });
ConversationMessage.hasMany(ConversationSavedMessage, { as: 'saves', foreignKey: 'messageId', ...cascade });
User.hasMany(ConversationSavedMessage, { as: 'savedMessages', foreignKey: 'userId', ...cascade });
ConversationSavedMessage.belongsTo(ConversationMessage, { as: 'message', foreignKey: 'messageId' });
// No database constraint: the chat of a deleted team or department simply stops being listed.
Conversation.belongsTo(Team, { as: 'team', foreignKey: 'teamId', constraints: false });
Conversation.belongsTo(Department, { as: 'department', foreignKey: 'departmentId', constraints: false });
// Team channels: deleting a team deletes its channels (their conversations are removed in code).
Team.hasMany(Channel, { as: 'channels', foreignKey: 'teamId', ...cascade });
Channel.belongsTo(Team, { as: 'team', foreignKey: 'teamId' });
Channel.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });
Channel.hasMany(ChannelMember, { as: 'members', foreignKey: 'channelId', ...cascade });
ChannelMember.belongsTo(User, { as: 'user', foreignKey: 'userId', ...cascade });
Conversation.belongsTo(Channel, { as: 'channel', foreignKey: 'channelId', constraints: false });

// Video meetings
Organization.hasMany(Meeting, { as: 'meetings', foreignKey: 'organizationId', ...cascade });
Meeting.belongsTo(User, { as: 'host', foreignKey: 'hostId', onDelete: 'SET NULL' });
Meeting.hasMany(MeetingParticipant, { as: 'participants', foreignKey: 'meetingId', ...cascade });
MeetingParticipant.belongsTo(User, { as: 'user', foreignKey: 'userId', ...cascade });
Meeting.hasMany(MeetingUpdate, { as: 'updates', foreignKey: 'meetingId', ...cascade });
MeetingUpdate.belongsTo(User, { as: 'author', foreignKey: 'authorId', onDelete: 'SET NULL' });
Meeting.hasMany(MeetingPoll, { as: 'polls', foreignKey: 'meetingId', ...cascade });
MeetingPoll.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });
Meeting.hasMany(MeetingChatMessage, { as: 'chatMessages', foreignKey: 'meetingId', ...cascade });
Meeting.hasMany(MeetingTranscriptLine, { as: 'transcript', foreignKey: 'meetingId', ...cascade });
Meeting.hasMany(MeetingRecording, { as: 'recordings', foreignKey: 'meetingId', ...cascade });
MeetingRecording.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });
Meeting.hasMany(MeetingAttendance, { as: 'attendance', foreignKey: 'meetingId', ...cascade });
Meeting.hasMany(MeetingFile, { as: 'files', foreignKey: 'meetingId', ...cascade });
Meeting.hasMany(MeetingQuestion, { as: 'questions', foreignKey: 'meetingId', ...cascade });
Meeting.hasMany(MeetingSearchChunk, { as: 'searchChunks', foreignKey: 'meetingId', ...cascade });
Meeting.hasOne(MeetingCalendarLink, { as: 'calendarLink', foreignKey: 'meetingId', ...cascade });
MeetingCalendarLink.belongsTo(Meeting, { as: 'meeting', foreignKey: 'meetingId' });
User.hasMany(CalendarConnection, { as: 'calendarConnections', foreignKey: 'userId', ...cascade });
CalendarConnection.hasMany(MeetingCalendarLink, { as: 'links', foreignKey: 'connectionId', ...cascade });

// Organization goals & key results (OKRs)
Organization.hasMany(Goal, { as: 'goals', foreignKey: 'organizationId', ...cascade });
Goal.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
Goal.belongsTo(Project, { as: 'project', foreignKey: 'projectId', onDelete: 'SET NULL', constraints: false });
Goal.belongsTo(User, { as: 'owner', foreignKey: 'ownerId', onDelete: 'SET NULL' });
Goal.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });
Goal.belongsTo(Goal, { as: 'parent', foreignKey: 'parentGoalId', onDelete: 'SET NULL' });
Goal.hasMany(Goal, { as: 'children', foreignKey: 'parentGoalId' });
Goal.hasMany(KeyResult, { as: 'keyResults', foreignKey: 'goalId', ...cascade });
KeyResult.belongsTo(Goal, { as: 'goal', foreignKey: 'goalId' });
KeyResult.belongsTo(User, { as: 'owner', foreignKey: 'ownerId', onDelete: 'SET NULL' });
KeyResult.hasMany(KeyResultLink, { as: 'links', foreignKey: 'keyResultId', ...cascade });
KeyResult.hasMany(KeyResultCheckIn, { as: 'checkIns', foreignKey: 'keyResultId', ...cascade });
KeyResultLink.belongsTo(KeyResult, { as: 'keyResult', foreignKey: 'keyResultId' });
KeyResultLink.belongsTo(Issue, { as: 'issue', foreignKey: 'issueId', ...cascade });
KeyResultCheckIn.belongsTo(KeyResult, { as: 'keyResult', foreignKey: 'keyResultId' });
KeyResultCheckIn.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });

// Organization wiki pages
Organization.hasMany(WikiPage, { as: 'wikiPages', foreignKey: 'organizationId', ...cascade });
WikiPage.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
WikiPage.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });
WikiPage.belongsTo(User, { as: 'updatedBy', foreignKey: 'updatedById', onDelete: 'SET NULL' });
WikiPage.belongsTo(WikiPage, { as: 'parent', foreignKey: 'parentId', constraints: false });
WikiPage.hasMany(WikiPage, { as: 'children', foreignKey: 'parentId', constraints: false });
WikiPage.hasMany(WikiPageRevision, { as: 'revisions', foreignKey: 'pageId', ...cascade });
WikiPageRevision.belongsTo(WikiPage, { as: 'page', foreignKey: 'pageId' });
WikiPageRevision.belongsTo(User, { as: 'editor', foreignKey: 'editorId', onDelete: 'SET NULL' });
WikiPage.hasMany(WikiFile, { as: 'files', foreignKey: 'pageId', ...cascade });
WikiFile.belongsTo(WikiPage, { as: 'page', foreignKey: 'pageId' });
WikiFile.belongsTo(User, { as: 'uploader', foreignKey: 'uploaderId', onDelete: 'SET NULL' });
Organization.hasMany(WikiFile, { as: 'wikiFiles', foreignKey: 'organizationId', ...cascade });
WikiFile.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });

// Devices that receive this person's push notifications
User.hasMany(PushSubscription, { as: 'pushSubscriptions', foreignKey: 'userId', ...cascade });

// Personal API tokens (scripting / integrations)
User.hasMany(ApiToken, { as: 'apiTokens', foreignKey: 'userId', ...cascade });
ApiToken.belongsTo(User, { as: 'user', foreignKey: 'userId' });

// Signed-in browsers/devices (listed in Settings → Security; each can be signed out on its own)
User.hasMany(UserSession, { as: 'sessions', foreignKey: 'userId', ...cascade });
UserSession.belongsTo(User, { as: 'user', foreignKey: 'userId' });

// Organization SCIM tokens (IdP user provisioning)
Organization.hasMany(ScimToken, { as: 'scimTokens', foreignKey: 'organizationId', ...cascade });
ScimToken.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });

Organization.hasMany(WebhookEndpoint, { as: 'webhookEndpoints', foreignKey: 'organizationId', ...cascade });
WebhookEndpoint.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
WebhookEndpoint.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });

Organization.hasMany(EmbedApp, { as: 'embedApps', foreignKey: 'organizationId', ...cascade });
EmbedApp.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
EmbedApp.belongsTo(User, { as: 'createdBy', foreignKey: 'createdById', onDelete: 'SET NULL' });

// Portal-wide configuration
WorkspaceSetting.belongsTo(User, { as: 'updatedBy', foreignKey: 'updatedById', onDelete: 'SET NULL' });

// Organization admin audit trail
Organization.hasMany(WorkspaceAuditLog, { as: 'auditLogs', foreignKey: 'organizationId', ...cascade });
WorkspaceAuditLog.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
WorkspaceAuditLog.belongsTo(User, { as: 'actor', foreignKey: 'actorId', onDelete: 'SET NULL' });

// Attendance & timesheets (HR records)
Organization.hasOne(HrSetting, { as: 'hrSetting', foreignKey: 'organizationId', ...cascade });
HrSetting.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
Organization.hasMany(OrgHoliday, { as: 'holidays', foreignKey: 'organizationId', ...cascade });
OrgHoliday.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
Organization.hasMany(AttendanceRecord, { as: 'attendanceRecords', foreignKey: 'organizationId', ...cascade });
AttendanceRecord.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
AttendanceRecord.belongsTo(User, { as: 'user', foreignKey: 'userId', ...cascade });
AttendanceRecord.belongsTo(User, { as: 'updatedBy', foreignKey: 'updatedById', onDelete: 'SET NULL' });
Organization.hasMany(AttendanceRegularization, { as: 'regularizations', foreignKey: 'organizationId', ...cascade });
AttendanceRegularization.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
AttendanceRegularization.belongsTo(User, { as: 'user', foreignKey: 'userId', ...cascade });
AttendanceRegularization.belongsTo(User, { as: 'reviewedBy', foreignKey: 'reviewedById', onDelete: 'SET NULL' });
Organization.hasMany(LeaveRequest, { as: 'leaveRequests', foreignKey: 'organizationId', ...cascade });
LeaveRequest.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
LeaveRequest.belongsTo(User, { as: 'user', foreignKey: 'userId', ...cascade });
LeaveRequest.belongsTo(User, { as: 'reviewedBy', foreignKey: 'reviewedById', onDelete: 'SET NULL' });
Organization.hasMany(AttendancePeriod, { as: 'attendancePeriods', foreignKey: 'organizationId', ...cascade });
AttendancePeriod.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
AttendancePeriod.belongsTo(User, { as: 'closedBy', foreignKey: 'closedById', onDelete: 'SET NULL' });
Organization.hasMany(Timesheet, { as: 'timesheets', foreignKey: 'organizationId', ...cascade });
Timesheet.belongsTo(Organization, { as: 'organization', foreignKey: 'organizationId' });
Timesheet.belongsTo(User, { as: 'user', foreignKey: 'userId', ...cascade });
Timesheet.belongsTo(User, { as: 'reviewedBy', foreignKey: 'reviewedById', onDelete: 'SET NULL' });

export {
  sequelize,
  User,
  ApiToken,
  UserSession,
  ScimToken,
  WebhookEndpoint,
  EmbedApp,
  Project,
  ProjectMember,
  Status,
  WorkflowTransitionRule,
  Label,
  Component,
  Version,
  IssueFixVersion,
  IssueAffectedVersion,
  CustomField,
  IssueCustomFieldValue,
  Issue,
  IssueLabel,
  IssueLink,
  IssueExternalLink,
  IssueWatcher,
  Sprint,
  Comment,
  CommentReaction,
  Attachment,
  WorkLog,
  HrSetting,
  OrgHoliday,
  AttendanceRecord,
  AttendanceRegularization,
  LeaveRequest,
  AttendancePeriod,
  Timesheet,
  WorkTimer,
  Activity,
  Notification,
  AutomationRule,
  IssueTemplate,
  RecurringTask,
  SavedFilter,
  WorkspaceSetting,
  WorkspaceAuditLog,
  ChatMessage,
  ChatMessageIssue,
  ChatReaction,
  ChatFile,
  StandupUpdate,
  Organization,
  OrganizationMember,
  OrganizationRole,
  Plan,
  Department,
  Team,
  TeamMember,
  SecretSantaGame,
  SecretSantaParticipant,
  SecretSantaSeason,
  CalendarEvent,
  SupportMessage,
  Conversation,
  ConversationHiddenMessage,
  ConversationMember,
  ConversationFile,
  ConversationMessage,
  ConversationMessageRevision,
  ConversationDoc,
  ConversationPoll,
  ConversationApproval,
  ConversationReaction,
  ConversationSavedMessage,
  Channel,
  ChannelMember,
  Meeting,
  MeetingParticipant,
  MeetingUpdate,
  MeetingPoll,
  MeetingChatMessage,
  MeetingTranscriptLine,
  MeetingRecording,
  MeetingAttendance,
  MeetingFile,
  MeetingQuestion,
  MeetingSearchChunk,
  CalendarConnection,
  MeetingCalendarLink,
  PushSubscription,
  Goal,
  WikiPage,
  WikiPageRevision,
  WikiFile,
  ShowcasePortrait,
  ShareLink,
  IntakeForm,
  IntakeSubmission,
  KeyResult,
  KeyResultCheckIn,
  KeyResultLink,
};
