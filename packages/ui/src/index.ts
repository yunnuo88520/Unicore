// Author: yunnuo <ymz@ebox.vip>
// Description: Barrel for the shared UI primitive layer.
export { Button, buttonVariants, type ButtonProps } from './button';
export { Input, Textarea, NativeSelect, Label, ControlLabelProvider, controlSurface, controlVariants, labelText, fieldText, fieldErrorText } from './input';
export { FieldFeedback } from './field-feedback';
export { Badge, badgeVariants, type BadgeProps } from './badge';
export { Icon, IconBadge, iconSizes, type IconBadgeProps, type IconComponent, type IconProps, type IconSize } from './icon';
export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from './card';
export { StatCard, type StatCardProps } from './stat-card';
export { EmptyState, type EmptyStateProps } from './empty-state';
export { PageHeader, PageTitleTarget, type PageHeaderProps } from './page-header';
export {
  PageContainer,
  PageSection,
  FormSection,
  FormGrid,
  FormActionsBar,
  DescriptionList,
  type PageContainerProps,
  type PageSectionProps,
  type FormSectionProps,
  type FormGridProps,
  type FormActionsBarProps,
  type DescriptionItem,
  type DescriptionListProps,
} from './page-layout';
export { Alert, type AlertProps } from './alert';
export { Drawer, DrawerTrigger, DrawerClose, DrawerContent, FormDrawer, FormDrawerCancel, useDrawerFormState } from './drawer';
export { Popover, PopoverTrigger, PopoverAnchor, PopoverClose, PopoverContent } from './popover';
export { RadioGroup, RadioGroupItem } from './radio-group';
export { Breadcrumb, BreadcrumbItem, BreadcrumbSeparator } from './breadcrumb';
export { Kbd } from './kbd';
export { Separator, Skeleton, Avatar, Progress } from './misc';
export { Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableEmpty } from './table';
export { Dialog, DialogTrigger, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, Modal, AlertDialog, AlertDialogTrigger, ConfirmDialog } from './dialog';
export { Select, SelectValue, SelectTrigger, SelectContent, SelectItem, SimpleSelect, selectOptions, selectTriggerVariants } from './select';
export { Switch, SwitchPrimitive } from './switch';
export { Checkbox } from './checkbox';
export { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from './dropdown-menu';
export { Tabs, TabsPrimitive } from './tabs';
export { Tooltip } from './tooltip';
export { MessageProvider, useMessage, type MessageAPI, type MessageOptions, type MessageProviderProps, type MessageType } from './message';
export { SelectionActionBar, type SelectionAction, type SelectionActionBarProps } from './selection-action-bar';
// RichTextEditor (Tiptap) stays out of this barrel: import from '@unicore/ui/editor'
// so heavy dependencies load only in the routes that use them.

export { TableDragHandle, useTableRowDrag, type TableDropPosition } from './table-drag';
