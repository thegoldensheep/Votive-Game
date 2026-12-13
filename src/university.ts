export const scientistCourses = ['peerReview', 'crossDiscipline', 'independentStudy', 'labNotes'] as const
export type ScientistCourse = typeof scientistCourses[number]
export const isScientistCourse = (id: string): id is ScientistCourse =>
  scientistCourses.some((course) => course === id)

export const scientistNames: Record<ScientistCourse, string> = {
  peerReview: 'Peer Review',
  crossDiscipline: 'Cross-Discipline',
  independentStudy: 'Independent Study',
  labNotes: 'Lab Notes',
}

export const researchBoost = { peerReview: 40, crossDiscipline: 50, independentStudy: 35 }
export const notesCap = 30
export const notesPercent = 10
export const scientistEffects: Record<ScientistCourse, string> = {
  peerReview: '+' + researchBoost.peerReview + '% research when both scientists in this hall study the same project.',
  crossDiscipline: '+' + researchBoost.crossDiscipline + '% research when this hall’s scientists study different projects.',
  independentStudy: '+' + researchBoost.independentStudy + '% research while the only active researcher in this hall.',
  labNotes: 'Save ' + notesPercent + '% of your work when a project finishes. Apply up to ' + notesCap + ' points to your next study.',
}
