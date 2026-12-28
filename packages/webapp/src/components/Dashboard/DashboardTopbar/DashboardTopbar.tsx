import {
  Navbar,
  NavbarGroup,
  NavbarDivider,
  Button,
  Classes,
  Tooltip,
  Position,
  MenuItem,
  Menu,
  MenuDivider,
  Popover,
} from '@blueprintjs/core';
import {
  BellIcon,
  CircleInfoIcon,
  CircleQuestionIcon,
  PencilIcon,
  SquareArrowUpRightIcon,
} from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import {
  DashboardHamburgerButton,
  DashboardQuickSearchButton,
} from './_components';
import type { WithDashboardProps } from '@/containers/Dashboard/withDashboard';
import type { WithDashboardActionsProps } from '@/containers/Dashboard/withDashboardActions';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import type { WithUniversalSearchActionsProps } from '@/containers/UniversalSearch/withUniversalSearchActions';
import { FormattedMessage as T, Hint, If } from '@/components';
import DashboardBackLink from '@/components/Dashboard/DashboardBackLink';
import DashboardBreadcrumbs from '@/components/Dashboard/DashboardBreadcrumbs';
import DashboardTopbarUser from '@/components/Dashboard/TopbarUser';
import { DialogsName } from '@/constants/dialogs';
import { DRAWERS } from '@/constants/drawers';
import {
  COMMUNITY_BIGCAPITAL_LINK,
  DOCS_BIGCAPITAL_LINK,
} from '@/constants/routes';
import { withDashboard } from '@/containers/Dashboard/withDashboard';
import { withDashboardActions } from '@/containers/Dashboard/withDashboardActions';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { QuickNewDropdown } from '@/containers/QuickNewDropdown/QuickNewDropdown';
import { withUniversalSearchActions } from '@/containers/UniversalSearch/withUniversalSearchActions';
import { useNotificationsUnreadCount } from '@/hooks/query/notifications';
import { useDashboardMeta } from '@/hooks/query/users';
import { useDrawerActions } from '@/hooks/state/dashboard';

type DashboardTopbarProps = Pick<
  WithDashboardProps,
  'pageTitle' | 'pageHint' | 'editViewId' | 'sidebarExpended'
> &
  Pick<WithDashboardActionsProps, 'toggleSidebarExpand'> &
  Pick<WithUniversalSearchActionsProps, 'openGlobalSearch'> &
  Pick<WithDialogActionsProps, 'openDialog'>;

/**
 * Dashboard topbar.
 */
function DashboardTopbar({
  // #withDashboard
  pageTitle,
  editViewId,
  pageHint,

  // #withDashboardActions
  toggleSidebarExpand,

  // #withDashboard
  sidebarExpended,

  // #withGlobalSearch
  openGlobalSearch,

  // #withDialogActions
  openDialog,
}: DashboardTopbarProps) {
  const history = useHistory();
  const { openDrawer } = useDrawerActions();
  const { data: unreadCount = 0 } = useNotificationsUnreadCount();
  const { data: dashboard } = useDashboardMeta();

  /**
   * Open the feedback form from the Help menu.
   */
  function handleShareFeedback() {
    openDialog(DialogsName.Feedback);
  }

  const handlerClickEditView = () => {
    history.push(`/custom_views/${editViewId}/edit`);
  };

  const handleSidebarToggleBtn = () => {
    toggleSidebarExpand();
  };

  const handleNotificationsClick = () => {
    openDrawer(DRAWERS.NOTIFICATIONS);
  };

  return (
    <div className="dashboard__topbar" data-testId={'dashboard-topbar'}>
      <div className="dashboard__topbar-left">
        <div className="dashboard__topbar-sidebar-toggle">
          <Tooltip
            content={
              !sidebarExpended ? (
                <T id={'open_sidebar'} />
              ) : (
                <T id={'close_sidebar'} />
              )
            }
            position={Position.RIGHT}
          >
            <DashboardHamburgerButton
              expanded={sidebarExpended}
              onClick={handleSidebarToggleBtn}
            />
          </Tooltip>
        </div>

        <div className="dashboard__title">
          <h1>{pageTitle}</h1>

          <If condition={!!pageHint}>
            <div className="dashboard__hint">
              <Hint content={pageHint} icon={<CircleInfoIcon />} />
            </div>
          </If>

          <If condition={!!editViewId}>
            <Button
              className={Classes.MINIMAL + ' button--view-edit'}
              icon={<PencilIcon />}
              aria-label={intl.get('edit_custom_view')}
              onClick={handlerClickEditView}
            />
          </If>
        </div>

        <div className="dashboard__breadcrumbs">
          <DashboardBreadcrumbs />
        </div>
        <DashboardBackLink />
      </div>

      <div className="dashboard__topbar-right">
        <Navbar className="dashboard__topbar-navbar">
          <NavbarGroup>
            <DashboardQuickSearchButton onClick={() => openGlobalSearch()} />
            <QuickNewDropdown />
            <Tooltip
              content={<T id={'notifications'} />}
              position={Position.BOTTOM}
            >
              <div style={{ position: 'relative', display: 'inline-block' }}>
                <Button
                  className={Classes.MINIMAL}
                  icon={<BellIcon />}
                  aria-label={intl.get('notifications')}
                  onClick={handleNotificationsClick}
                />
                {unreadCount > 0 && (
                  <span
                    className="notification-badge"
                    style={{
                      position: 'absolute',
                      top: -7,
                      insetInlineEnd: -4,
                      pointerEvents: 'none',
                      minWidth: '18px',
                      height: '18px',
                      padding: '0 5px',
                      fontSize: '11px',
                      lineHeight: '18px',
                      borderRadius: '9px',
                      backgroundColor: '#db3737',
                      color: 'white',
                      textAlign: 'center',
                      fontWeight: 600,
                    }}
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </div>
            </Tooltip>

            <Popover
              content={
                <Menu>
                  <MenuItem
                    text={'Documents'}
                    onClick={() => window.open(DOCS_BIGCAPITAL_LINK)}
                    labelElement={<SquareArrowUpRightIcon />}
                  />
                  <MenuItem
                    text={'Community support'}
                    onClick={() => window.open(COMMUNITY_BIGCAPITAL_LINK)}
                    labelElement={<SquareArrowUpRightIcon />}
                  />
                  <MenuItem
                    text={'Keyboard shortcuts'}
                    onClick={() => openDialog(DialogsName.KeyboardShortcutForm)}
                  />
                  {dashboard?.feedbackEnabled && (
                    <>
                      <MenuDivider />
                      <MenuItem
                        data-testId="share-feedback"
                        text={intl.get('feedback.title')}
                        onClick={handleShareFeedback}
                      />
                    </>
                  )}
                </Menu>
              }
            >
              <Button
                className={Classes.MINIMAL}
                icon={<CircleQuestionIcon />}
                text={<T id={'help'} />}
              />
            </Popover>
            <NavbarDivider />
          </NavbarGroup>
        </Navbar>

        <div className="dashboard__topbar-user">
          <DashboardTopbarUser />
        </div>
      </div>
    </div>
  );
}

export default FF.pipe(
  DashboardTopbar,
  withDialogActions,
  withDashboardActions,
  withDashboard(({ pageTitle, pageHint, editViewId, sidebarExpended }) => ({
    pageTitle,
    editViewId,
    sidebarExpended,
    pageHint,
  })),
  withUniversalSearchActions,
);
