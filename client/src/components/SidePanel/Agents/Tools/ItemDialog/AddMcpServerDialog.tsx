import { Permissions, PermissionTypes } from 'librechat-data-provider';
import MCPServerDialog from '~/components/SidePanel/MCPBuilder/MCPServerDialog';
import { useHasAccess } from '~/hooks';

interface Props {
  open: boolean;
  triggerRef?: React.RefObject<HTMLButtonElement>;
  onOpenChange: (open: boolean) => void;
}

export default function AddMcpServerDialog({ open, onOpenChange, triggerRef }: Props) {
  const permissionType = PermissionTypes.MCP_SERVERS;
  const canUse = useHasAccess({ permissionType, permission: Permissions.USE });
  const canCreate = useHasAccess({ permissionType, permission: Permissions.CREATE });
  if (!canUse || !canCreate) return null;
  return <MCPServerDialog triggerRef={triggerRef} open={open} onOpenChange={onOpenChange} />;
}
