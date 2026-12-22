import { View } from 'react-native'
import { useStore } from '../features/store'
import { TaskTile } from '../features/TaskBits'
import { clock, dayInText, relativeDay } from '../ui/format'
import { Card, Empty, IconTile, NavHeader, Screen, SecondaryButton, T } from '../ui/kit'

/** Tasks and notes deleted in the last 30 days, with a button to bring each one back. */
export default function Deleted() {
  const { plan, now, colors, restore } = useStore()
  const items = plan.trash ?? []
  return <Screen header={<NavHeader title="Recently deleted" back="Back" />}>
    {items.length ? <>
      <T v="bodySm" color={colors.muted}>Kept on this phone for 30 days, then removed for good. Signing out clears this list.</T>
      <Card style={{ paddingVertical: 0 }}>
        {items.map((item, i) => <View key={item.value.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12,
          borderBottomWidth: i === items.length - 1 ? 0 : 1, borderBottomColor: colors.line }}>
          {item.kind === 'task' ? <TaskTile task={item.value} /> : <IconTile icon="note-text-outline" tint={colors.muted} />}
          <View style={{ flex: 1, gap: 2 }}>
            <T v="titleSm" numberOfLines={2}>{item.value.title || (item.kind === 'note' ? item.value.body.split('\n')[0] : '') || 'Untitled note'}</T>
            <T v="bodySm" color={colors.muted}>{item.kind === 'note' ? 'Note' : item.value.workAt === null ? 'Task' : relativeDay(item.value.workAt, now) + ', ' + clock(item.value.workAt)}
              {' · deleted ' + dayInText(item.at, now)}</T>
          </View>
          <SecondaryButton compact tone="primary" label="Restore" onPress={() => void restore(item.value.id)} />
        </View>)}
      </Card>
    </> : <Empty icon="delete-empty-outline" title="Nothing deleted" body="Tasks and notes you delete stay here for 30 days, so you can bring them back." />}
  </Screen>
}
