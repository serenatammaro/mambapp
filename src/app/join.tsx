import { router } from 'expo-router';
import { CreateTeamForm, JoinTeamForm } from '@/components/TeamForms';
import { Screen } from '@/components/ui';

export default function JoinScreen() {
  return (
    <Screen>
      <JoinTeamForm onDone={() => router.back()} />
      <CreateTeamForm onDone={() => router.replace('/')} />
    </Screen>
  );
}
