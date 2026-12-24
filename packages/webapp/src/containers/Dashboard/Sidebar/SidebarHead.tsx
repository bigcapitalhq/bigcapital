import {
  Button,
  InputGroup,
  Popover,
  Menu,
  MenuItem,
  MenuDivider,
  Position,
} from '@blueprintjs/core';
import styled, { x } from '@xstyled/emotion';
import * as FF from 'fp-ts/function';
import { useMemo, useState } from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import type { ComponentType } from 'react';
import { Icon, IconProps, FormattedMessage as T } from '@/components';
import { UpgradeToGoMenuItem } from '@/components/Dashboard/UpgradeToGoMenuItem';
import { AbilitySubject, PreferencesAbility } from '@/constants/abilityOption';
import { NS } from '@/constants/classes';
import { DRAWERS } from '@/constants/drawers';
import { Features } from '@/constants/features';
import {
  withDrawerActions,
  WithDrawerActionsProps,
} from '@/containers/Drawer/withDrawerActions';
import { useWorkspaces } from '@/ee/workspaces/hooks/query';
import { useSwitchOrganization } from '@/ee/workspaces/hooks/useSwitchOrganization';
import {
  useCurrentOrganizationMetadata,
  useDashboardMeta,
} from '@/hooks/query';
import {
  useAuthOrganizationId,
  useAuthActions,
  useFeatureCan,
} from '@/hooks/state';
import { useTrackInteraction } from '@/hooks/useTrackInteraction';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';
import { firstLettersArgs } from '@/utils';

// Popover modifiers.
const POPOVER_MODIFIERS: import('@blueprintjs/core').PopoverProps['modifiers'] =
  {
    offset: { options: { offset: [28, 8] } },
  };

// Minimum number of workspaces required to show the search input.
const WORKSPACES_SEARCH_MIN_COUNT = 4;

const DashboardOrganizationMenu = styled(Menu)`
  padding: 10px;
  min-width: 280px;
  max-height: 500px;
  display: flex;
  flex-direction: column;
  overflow: hidden;

  .org-workspace-item {
    padding: 8px 10px;

    &.is-active {
      background: rgba(255, 255, 255, 0.08);
    }

    &:hover:not(.is-active):not(.${NS}-disabled) {
      background: rgba(255, 255, 255, 0.05);
    }

    &.${NS}-disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }

  .${NS}-menu-divider {
    margin: 8px 0;
    border-top-color: rgba(255, 255, 255, 0.1);
  }

  .${NS}-menu-item {
    color: rgba(255, 255, 255, 0.9);
    border-radius: 4px;
    line-height: 20px;

    &:hover:not(.${NS}-disabled) {
      background: rgba(255, 255, 255, 0.1);
      color: #fff;
    }

    .${NS}-icon {
      color: rgba(255, 255, 255, 0.6);
    }
  }
`;

const DashboardSearchInput = styled(InputGroup)`
  background: rgba(255, 255, 255, 0.05);
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: none;

  .${NS}-input {
    background: transparent;
    color: #fff;

    &::placeholder {
      color: rgba(255, 255, 255, 0.35);
    }
  }

  .${NS}-icon {
    color: rgba(255, 255, 255, 0.35);
  }

  &:focus-within,
  &.${NS}-active {
    border-color: rgba(17, 131, 218, 0.55);
    box-shadow: 0 0 0 1px rgba(17, 131, 218, 0.35);
  }
`;

interface SidebarHeadProps extends Pick<WithDrawerActionsProps, 'openDrawer'> {}

// The shared `Icon` ignores the legacy `size` prop (it wants `iconSize`) and
// renders it as a DOM attribute; accepted here to preserve the current output.
const SidebarIcon = Icon as unknown as ComponentType<
  IconProps & { size?: number }
>;

/**
 * Sidebar head.
 */
function SidebarHeadJSX({
  // #withDrawerActions
  openDrawer,
}: SidebarHeadProps) {
  const track = useTrackInteraction();
  const metadata = useCurrentOrganizationMetadata();
  const { data: dashboard } = useDashboardMeta();
  const showUpgrade =
    dashboard?.isBigcapitalCloud === false &&
    dashboard.enterpriseLicenseActive === false;
  const history = useHistory();
  const canManageLicense = useAbilityContext().can(
    PreferencesAbility.Mutate,
    AbilitySubject.Preferences,
  );
  const { featureCan } = useFeatureCan();
  const canUseWorkspaces = featureCan(Features.Workspaces);
  const { data: cachedWorkspaces } = useWorkspaces();
  const workspaces = canUseWorkspaces ? cachedWorkspaces : undefined;
  const currentOrganizationId = useAuthOrganizationId();
  const switchOrganization = useSwitchOrganization();
  const { setLogout } = useAuthActions();
  const [searchQuery, setSearchQuery] = useState('');

  const filteredWorkspaces = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return workspaces || [];

    return (workspaces || []).filter((workspace) =>
      (workspace.metadata?.name || workspace.organizationId)
        .toLowerCase()
        .includes(query),
    );
  }, [workspaces, searchQuery]);

  const handleSwitchWorkspace = (organizationId: string) => {
    if (organizationId === currentOrganizationId) {
      return;
    }
    switchOrganization(organizationId);
  };

  /** Record the Enterprise offer only when its menu opens. */
  function onMenuOpened() {
    if (showUpgrade)
      track('Upgrade prompt viewed', { surface: 'enterprise-menu' });
  }

  /** Count both portal and preference navigation from the Enterprise offer. */
  function trackUpgrade() {
    track('Upgrade clicked', { surface: 'enterprise-menu' });
  }

  /** Opens the license form for users who can manage preferences. */
  function openEnterprisePreferences() {
    trackUpgrade();
    history.push('/preferences/enterprise');
  }

  const handleLogout = () => {
    setLogout();
  };

  return (
    <div className="sidebar__head">
      <div className="sidebar__head-organization">
        <Popover
          onOpened={onMenuOpened}
          modifiers={POPOVER_MODIFIERS}
          rootBoundary="viewport"
          content={
            <DashboardOrganizationMenu>
              <x.div
                display="flex"
                alignItems="center"
                gap={3}
                py={'8px'}
                px={'10px'}
                backgroundColor="rgba(255, 255, 255, 0.05)"
                borderRadius={4}
              >
                {metadata?.logoUri ? (
                  <x.img
                    src={metadata?.logoUri}
                    alt={metadata?.name}
                    h={'60px'}
                    w={'60px'}
                    borderRadius={10}
                    objectFit="cover"
                  />
                ) : (
                  <x.div
                    h={'60px'}
                    w={'60px'}
                    lineHeight="60px"
                    borderRadius={10}
                    backgroundColor="#CB22E5"
                    textAlign="center"
                    fontWeight={400}
                    fontSize={16}
                    color="#fff"
                  >
                    {firstLettersArgs(...(metadata?.name || '').split(' '))}
                  </x.div>
                )}
                <x.div fontWeight={600} color="#fff">
                  {metadata?.name}
                </x.div>
              </x.div>
              {canUseWorkspaces && (
                <>
                  <MenuDivider />
                  <MenuItem
                    icon={<SidebarIcon icon={'list'} size={16} />}
                    text={<T id={'workspaces.view_all_workspaces'} />}
                    onClick={() => openDrawer(DRAWERS.ORGANIZATIONS_LIST)}
                  />
                  <MenuDivider />
                </>
              )}

              {(workspaces?.length ?? 0) > WORKSPACES_SEARCH_MIN_COUNT && (
                <x.div mb={'10px'} px={'2px'} flexShrink={0}>
                  <DashboardSearchInput
                    leftIcon="search"
                    placeholder={intl.get(
                      'workspaces.search_workspaces_short',
                      { fallback: 'Search...' },
                    )}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </x.div>
              )}

              <x.div flex="1" minHeight={0} overflowY="auto">
                {filteredWorkspaces?.map((workspace) => {
                  const name =
                    workspace.metadata?.name || workspace.organizationId;
                  const initials = firstLettersArgs(...(name || '').split(' '));
                  const isActive =
                    workspace.organizationId === currentOrganizationId;
                  const isDisabled =
                    !workspace.isReady || workspace.isBuildRunning;

                  return (
                    <MenuItem
                      key={workspace.organizationId}
                      className={`org-workspace-item ${isActive ? 'is-active' : ''}`}
                      disabled={isDisabled}
                      onClick={() =>
                        handleSwitchWorkspace(workspace.organizationId)
                      }
                      text={
                        <x.div
                          display="flex"
                          alignItems="center"
                          gap={3}
                          w="100%"
                        >
                          {workspace.metadata?.logoUri ? (
                            <x.img
                              src={workspace.metadata.logoUri}
                              alt={name}
                              w={'28px'}
                              h={'28px'}
                              borderRadius={'10px'}
                              objectFit="cover"
                              flexShrink={0}
                            />
                          ) : (
                            <x.div
                              w={'28px'}
                              h={'28px'}
                              borderRadius={'10px'}
                              backgroundColor="#5c7c99"
                              display="flex"
                              alignItems="center"
                              justifyContent="center"
                              fontSize={12}
                              color="#fff"
                              flexShrink={0}
                            >
                              {initials}
                            </x.div>
                          )}
                          <x.span
                            flex={1}
                            overflow="hidden"
                            textOverflow="ellipsis"
                            whiteSpace="nowrap"
                            fontWeight={isActive ? 500 : undefined}
                          >
                            {name}
                          </x.span>
                          {isActive && (
                            <Icon
                              icon={'tick'}
                              iconSize={14}
                              color="#48aff0"
                              style={{ flexShrink: 0 }}
                            />
                          )}
                        </x.div>
                      }
                    />
                  );
                })}

                {canUseWorkspaces &&
                  searchQuery &&
                  filteredWorkspaces.length === 0 && (
                    <x.div
                      py={'12px'}
                      px={'10px'}
                      fontSize={13}
                      color="rgba(255, 255, 255, 0.5)"
                    >
                      {intl.get('workspaces.no_workspaces_found', {
                        fallback: 'No workspaces found.',
                      })}
                    </x.div>
                  )}
              </x.div>

              {canUseWorkspaces && (
                <>
                  <MenuDivider />
                  <MenuItem
                    icon={<SidebarIcon icon={'plus'} size={16} />}
                    text={<T id={'workspaces.create_workspace'} />}
                    onClick={() => openDrawer(DRAWERS.CREATE_WORKSPACE)}
                  />
                </>
              )}
              {showUpgrade && (
                <>
                  <MenuDivider />
                  <MenuItem
                    icon="office"
                    text={<T id="enterprise.upgrade" />}
                    {...(canManageLicense
                      ? { onClick: openEnterprisePreferences }
                      : {
                          onClick: trackUpgrade,
                          href: 'https://license.bigcapital.app/',
                          target: '_blank',
                          rel: 'noopener noreferrer',
                        })}
                  />
                </>
              )}
              <MenuDivider />
              <MenuItem
                icon={<SidebarIcon icon={'log-out'} size={16} />}
                text={<T id={'logout'} />}
                onClick={handleLogout}
              />
              <UpgradeToGoMenuItem />
            </DashboardOrganizationMenu>
          }
          position={Position.BOTTOM}
          minimal={true}
        >
          <Button
            className="title"
            rightIcon={<SidebarIcon icon={'caret-down-16'} size={16} />}
          >
            {metadata?.name}
          </Button>
        </Popover>
      </div>

      <div className="sidebar__head-logo">
        <Icon
          icon={'mini-bigcapital'}
          width={28}
          height={28}
          className="bigcapital--alt"
        />
      </div>
    </div>
  );
}

export const SidebarHead = FF.pipe(SidebarHeadJSX, withDrawerActions);
