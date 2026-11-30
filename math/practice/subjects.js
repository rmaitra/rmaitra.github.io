// ============ Practice subjects ============
// Each subject has its own topics, generators (one per problem type) and a JSON file
// of Learn content. Add a subject here and to SUBJECT_ORDER to give it a tab.
import { TOPIC_GENERATORS } from './algebra.js';
import { ARITHMETIC_GENERATORS } from './arithmetic.js';

// Per subject: its tab label and page title; where its Learn content is (dataFile,
// and the key inside it); the topic order; a label per problem type (typeMeta); and
// the generators. generators[topic][i] makes problems of the type typeMeta[topic][i]
// describes, so the two lists must stay in the same order.
export const SUBJECTS = {
  algebra: {
    label: 'Algebra',
    title: 'Algebra practice',
    dataKey: 'advancedAlgebra',
    dataFile: 'practice/algebra.json',
    topicOrder: ['complexNumbers', 'polynomialOperations', 'rationalExpressions', 'exponentialLogarithmic', 'conicSections', 'matrixAlgebra', 'systemsOfEquations'],
    typeMeta: {
      complexNumbers: [
        { label: 'Add Complex Numbers' }, { label: 'Multiply Complex Numbers' }, { label: 'Divide Complex Numbers' }
      ],
      polynomialOperations: [
        { label: 'Polynomial Long Division' }, { label: 'Factor Sum/Difference of Cubes' },
        { label: 'Factor Trinomials' }, { label: 'Remainder & Factor Theorems' }
      ],
      rationalExpressions: [
        { label: 'Simplify Rational Expressions' }, { label: 'Add Rational Expressions' }, { label: 'Solve Rational Equations' }
      ],
      exponentialLogarithmic: [
        { label: 'Solve Exponential Equations' }, { label: 'Solve Logarithmic Equations' },
        { label: 'Logarithm Properties' }, { label: 'Logarithmic Equations' }
      ],
      conicSections: [
        { label: 'Circle: Standard Form' }, { label: 'Ellipse Properties' }, { label: 'Parabola Properties' }, { label: 'Hyperbola Properties' }
      ],
      matrixAlgebra: [
        { label: 'Matrix Multiplication' }, { label: 'Determinants' }, { label: 'Matrix Inverse' }
      ],
      systemsOfEquations: [
        { label: '3×3 Linear Systems' }, { label: 'Nonlinear Systems' }
      ]
    },
    generators: TOPIC_GENERATORS
  },
  arithmetic: {
    label: 'Arithmetic',
    title: 'Arithmetic practice',
    dataKey: 'arithmetic',
    dataFile: 'practice/arithmetic.json',
    topicOrder: ['orderOfOperations', 'fractions', 'decimals', 'percentages', 'ratiosProportions', 'integers', 'exponentsRoots'],
    typeMeta: {
      orderOfOperations: [
        { label: 'Evaluate an Expression' }, { label: 'Evaluate with Exponents' }
      ],
      fractions: [
        { label: 'Add or Subtract Fractions' }, { label: 'Multiply or Divide Fractions' }
      ],
      decimals: [
        { label: 'Add or Subtract Decimals' }, { label: 'Multiply or Divide Decimals' }
      ],
      percentages: [
        { label: 'Percent of a Number' }, { label: 'Percent Change' }
      ],
      ratiosProportions: [
        { label: 'Simplify a Ratio' }, { label: 'Solve a Proportion' }
      ],
      integers: [
        { label: 'Add or Subtract Integers' }, { label: 'Multiply or Divide Integers' }
      ],
      exponentsRoots: [
        { label: 'Evaluate a Power' }, { label: 'Square or Cube Root' }
      ]
    },
    generators: ARITHMETIC_GENERATORS
  }
};
// The order of the subject tabs, after Stories
export const SUBJECT_ORDER = ['algebra', 'arithmetic'];
