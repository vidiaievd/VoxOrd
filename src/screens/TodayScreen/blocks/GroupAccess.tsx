import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { StudentSchool } from '../../../api/schools';
import { Icon } from '../../../components/ui';
import { useTranslation } from '../../../i18n';
import { useTheme } from '../../../providers/ThemeProvider';
import { dismissNotice, getDismissedNotices } from '../../../store/groupNoticeStore';
import { getOpenedCourseIds } from '../../../store/lastCourseStore';
import { groupNoticeKey, groupNotices } from '../blockLogic';
import { ensureSchoolEnrollment } from '../../../lib/schoolCourse';
import { useMyCourses } from '../../../hooks/useMyCourses';

interface GroupAccessProps {
  schools: readonly StudentSchool[] | null;
  onOpenCourse: (courseId: string) => void;
}

/**
 * Block 3 (the web's `GroupAccessNotice`): a group opened a course the learner has not
 * opened yet. One line per group (1.8-168); ✕ hides that group's line for good. The course opens
 * under the learner's enrolment in it, made under the group's school when there is none.
 */
export function GroupAccess({ schools, onOpenCourse }: GroupAccessProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const [known, setKnown] = useState<{ opened: Set<string>; dismissed: Set<string> } | null>(null);

  const myCourses = useMyCourses();
  // Bare membership ids: lines hidden before 1.8-168, one per school, still hide the school.
  const dismissKeys = useMemo(
    () =>
      (schools ?? []).flatMap((s) => [
        s.membershipId,
        ...s.groups.map((g) => groupNoticeKey(s.membershipId, g.groupId)),
      ]),
    [schools],
  );
  useEffect(() => {
    let live = true;
    Promise.all([getOpenedCourseIds(), getDismissedNotices(dismissKeys)]).then(
      ([opened, dismissed]) => live && setKnown({ opened, dismissed }),
    );
    return () => {
      live = false;
    };
  }, [dismissKeys]);

  // Until both are read, say nothing rather than flash a notice that is about to go.
  if (!known) return null;
  const notices = groupNotices(schools, known.opened, known.dismissed);
  if (notices.length === 0) return null;

  const hide = (key: string) => {
    void dismissNotice(key);
    setKnown((k) => (k ? { ...k, dismissed: new Set(k.dismissed).add(key) } : k));
  };

  const open = async (courseId: string, schoolId: string) => {
    const outcome = await ensureSchoolEnrollment(courseId, schoolId);
    if (outcome === 'enrolled') await myCourses.refresh().catch(() => undefined);
    onOpenCourse(courseId);
  };

  return (
    <View style={{ gap: 8 }}>
      {notices.map((n) => {
        const message = n.courseName
          ? t('today.groupAccess', { group: n.groupName, school: n.schoolName, course: n.courseName })
          : t('today.groupAccessNoCourse', { group: n.groupName, school: n.schoolName });
        return (
          <View
            key={n.dismissKey}
            style={{
              padding: 12,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: colors.neutral700,
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: 10,
            }}
          >
            <Icon name="GraduationCap" size={18} color={colors.accent300} />
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={[typography.secondary, { color: colors.text }]}>{message}</Text>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`${t('today.openCourse')}: ${n.courseName ?? ''}`}
                onPress={() => void open(n.courseId, n.schoolId)}
                style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
              >
                <Text style={[typography.secondary, { color: colors.accent300 }]}>
                  {t('today.openCourse')}
                </Text>
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('today.dismiss')}
              onPress={() => hide(n.dismissKey)}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginTop: -12, marginRight: -12 }}
            >
              <Icon name="XCircle" size={18} color={colors.neutral500} />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}
