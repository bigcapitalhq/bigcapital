// @ts-nocheck
import { Tooltip, Position, Classes } from '@blueprintjs/core';
import {
  CircleCheckIcon,
  CircleExclamationIcon,
  CircleInfoIcon,
  TriangleExclamationIcon,
  XIcon,
} from '@blueprintjs/icons/next';
import { formatDistanceToNow } from 'date-fns';
import React from 'react';
import styles from './NotificationsDrawer.module.scss';
import { Notification } from '@/hooks/query/notifications';

interface NotificationItemProps {
  notification: Notification;
  onClick?: (notification: Notification) => void;
  onDelete?: (notificationId: number) => void;
}

/**
 * Gets the icon based on notification type.
 * @param {string} type - Notification type
 * @returns The status icon with the matching intent color.
 */
function getTypeIcon(type: string) {
  switch (type) {
    case 'success':
      return <CircleCheckIcon className={Classes.INTENT_SUCCESS} size={20} />;
    case 'warning':
      return (
        <TriangleExclamationIcon className={Classes.INTENT_WARNING} size={20} />
      );
    case 'error':
      return (
        <CircleExclamationIcon className={Classes.INTENT_DANGER} size={20} />
      );
    case 'info':
    default:
      return <CircleInfoIcon className={Classes.INTENT_PRIMARY} size={20} />;
  }
}

/**
 * Notification item component.
 */
export function NotificationItem({
  notification,
  onClick,
  onDelete,
}: NotificationItemProps) {
  const icon = getTypeIcon(notification.type);
  const isUnread = !notification.readAt;

  const handleClick = () => {
    if (onClick && isUnread) {
      onClick(notification);
    }
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onDelete) {
      onDelete(notification.id);
    }
  };

  return (
    <div
      className={`${styles.notificationItem} ${isUnread ? styles.unread : ''}`}
      onClick={handleClick}
    >
      <div className={styles.iconContainer}>{icon}</div>
      <div className={styles.content}>
        <div className={styles.itemHeader}>
          <h4 className={styles.title}>{notification.title}</h4>
          <Tooltip
            content={new Date(notification.createdAt).toLocaleString()}
            position={Position.TOP}
          >
            <span className={styles.timestamp}>
              {formatDistanceToNow(new Date(notification.createdAt), {
                addSuffix: true,
              })}
            </span>
          </Tooltip>
        </div>
        <p className={styles.message}>{notification.message}</p>
        {notification.category && (
          <span className={styles.category}>{notification.category}</span>
        )}
      </div>
      <div className={styles.actions}>
        <Tooltip content="Delete" position={Position.TOP}>
          <button className={styles.deleteButton} onClick={handleDelete}>
            <XIcon size={14} />
          </button>
        </Tooltip>
        {isUnread && <div className={styles.unreadIndicator} />}
      </div>
    </div>
  );
}
