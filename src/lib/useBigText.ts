import { useWindowDimensions } from 'react-native';

/**
 * The phone's text is set to 130% or more. Pictures make room for words then: hide the jar
 * and Hazel from the bands, put an amount under its title, let chips wrap.
 */
export const useBigText = () => useWindowDimensions().fontScale >= 1.3;
