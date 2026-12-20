import {
  Button,
  Menu,
  MenuDivider,
  MenuItem,
  Popover,
} from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { Icon } from '../Icon';
import { AbilitySubject, PreferencesAbility } from '@/constants/abilityOption';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

interface DashboardPreferencesButtonProps {
  path: `/preferences/${string}`;
  onCustomizeTemplates?: () => void;
}

/** Shows the list's available template and preference actions in a gear menu. */
export function DashboardPreferencesButton({
  path,
  onCustomizeTemplates,
}: DashboardPreferencesButtonProps) {
  const history = useHistory();
  const ability = useAbilityContext();
  const canManagePreferences = ability.can(
    PreferencesAbility.Mutate,
    AbilitySubject.Preferences,
  );

  if (!canManagePreferences && !onCustomizeTemplates) {
    return null;
  }

  /** Opens the preferences page for this list. */
  const handlePreferencesClick = () => {
    history.push(path);
  };

  return (
    <Popover
      minimal
      placement="bottom-end"
      modifiers={{ offset: { options: { offset: [0, 4] } } }}
      content={
        <Menu>
          {onCustomizeTemplates && (
            <MenuItem
              icon={<Icon icon="pen-18" />}
              text={intl.get('customize_templates')}
              onClick={onCustomizeTemplates}
            />
          )}
          {onCustomizeTemplates && canManagePreferences && <MenuDivider />}
          {canManagePreferences && (
            <MenuItem
              icon={<Icon icon="settings-18" />}
              text={intl.get('preferences')}
              onClick={handlePreferencesClick}
            />
          )}
        </Menu>
      }
    >
      <Button
        minimal
        icon={<Icon icon="cog-16" />}
        aria-label={intl.get(
          canManagePreferences ? 'preferences' : 'customize_templates',
        )}
        aria-haspopup="menu"
      />
    </Popover>
  );
}
